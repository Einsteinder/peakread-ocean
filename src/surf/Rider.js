// One surfer on a board: water heights along the wave, the ride itself, poses and spray.
// The player (SurfMode) and the other surfers in the water (Lineup) are both Riders.
import { Group, Mesh, Vector3, Quaternion, Euler, BufferGeometry, Float32BufferAttribute } from '../engine/index.js';
import { SkinnedModel } from '../engine/render/Skinning.js';
import { loadGLB } from '../engine/loaders/GLTF.js';
import { prepare, mergePrepared } from '../world/boat/GeoKit.js';
import { createBoardMaterial, wetSurfer } from './WetLook.js';
import { SPRAY } from '../fx/Spray.js';
import { G } from '../engine/render/Frame.js';

const FROM = - 6, STEP = 0.75; // metres relative to the rider, + is out to sea

export const v = ( x, y, z ) => new Vector3( x, y, z ).normalize();

// Getting up, in seconds after the take-off: paddle hard with the wave, hands on the deck and chest
// up, feet swept under into a crouch, then stand. `rise` runs 0 prone, 1 pressed up, 2 crouch, 3 standing
export const PADDLE_IN = 0.7;
const RISE = [ [ PADDLE_IN, 0 ], [ PADDLE_IN + 0.32, 1 ], [ PADDLE_IN + 0.5, 1 ], [ PADDLE_IN + 1.0, 2 ], [ PADDLE_IN + 1.45, 3 ] ];
const UP = PADDLE_IN + 1.45, SINK = UP + 1.5, DOWN = 1.3; // no wave under the board: stand, slow down, lie back down
export const WIPE = 2.8; // seconds from being knocked off by whitewater to lying on the board again
const smooth = ( t ) => t * t * ( 3 - 2 * t );
const clamp = ( x, a, b ) => Math.max( a, Math.min( b, x ) );
// the part of the face a board can use, metres ahead of the crest
const HIGH = 1.5, LOW = 3.3;
function riseAt( time ) {

	if ( time <= RISE[ 0 ][ 0 ] ) return 0;
	for ( let i = 1; i < RISE.length; i ++ ) {

		const [ t0, a ] = RISE[ i - 1 ], [ t1, b ] = RISE[ i ];
		if ( time < t1 ) return a + ( b - a ) * smooth( ( time - t0 ) / ( t1 - t0 ) );

	}

	return 3;

}

const euler = ( x, y, z, order = 'XYZ' ) => new Quaternion().setFromEuler( new Euler( x, y, z, order ) );
const PRONE = euler( Math.PI / 2, 0, 0 );

export class Rider {

	// samples: water heights read along the wave's travel line; extra: more query points after the rider's own
	constructor( app, name, samples, extra = 0, board = [] ) {

		this.app = app;
		this.terrain = app.terrainData;
		this.query = app.query;
		this.samples = samples;
		this.slot = this.query.allocate( name, samples + 2 + extra );
		this.front = this.slot + samples + 1 + extra; // a point out to sea: whitewater on its way
		this.lookout = 8; // how far out that one is, m
		this.pos = new Vector3();
		this.state = 'paddle';
		this.vx = 0; // velocity on the water
		this.vz = 0;
		this.along = 0; // speed along the crest while riding
		this.dir = 1; // ride direction along the crest
		this.gap = 0; // how far the ridden crest is behind the rider
		this.sea = { x: 0, z: 1 }; // unit vector the waves come from, at the rider
		this.a0 = 0; // its azimuth
		this.turn = 0; // board bank, -1..1
		this.steer = 0; // eased input down (+) or up (-) the face
		this.push = 0; // eased input along the crest
		this.line = 1; // the way along the crest they are heading for
		this.theta = 0; // angle of the board off straight-to-the-beach, + along the crest
		this.omega = 0; // how fast that swings, rad/s
		this.speed = 0; // over the ground while riding, m/s
		this.stance = 1; // which way the chest faces; feet stay put through a cutback
		this.weight = 0; // -1 on the back foot .. 1 on the front foot
		this.crouch = 0;
		this.clock = 0;
		this.sprayOwed = 0;
		this.face = 1.6; // metres ahead of the crest
		this.rideTime = 0;
		this.riseT = 0; // seconds since the pop-up began, with or without a wave
		this.lost = 0;
		this.wipeTime = 0;
		this.down = 0; // how deep the surfer is held under, m
		this.grit = 0.75; // seconds they stay up in whitewater
		this.incoming = 0; // seconds until the whitewater seen further out has arrived
		this.rest = 0; // seconds before they can dive again
		this.agile = 5; // how fast they swing the board round, 1/s
		this.churn = 0; // seconds spent in whitewater
		this.calm = 0; // seconds before whitewater can knock them over again
		this.phase = 0;
		this.heading = Math.PI;
		this.root = new Group();
		this.root.name = name;
		app.scene.add( this.root );
		this.board = new Mesh( buildBoard( ...board ), createBoardMaterial() );
		this.board.castShadow = true;
		this.root.add( this.board );
		this.body = new Group();
		this.root.add( this.body );
		this.model = null;
		this.rise = 0;
		this.shown = null; // the pose drawn last: bones, turn and place of the body
		this.from = null; // pose being left, faded out over a moment
		this.fade = 0;

	}

	async loadRider( file, materials = surferLook( MALE_HANDS ) ) {

		const model = await SkinnedModel.create( await loadGLB( `models/characters/${ file }.glb` ), { materials } );
		for ( const m of model.materials ) {

			m.underwaterLighting = 'lite';
			m.roughness = Math.min( m.roughness, 0.55 ); // everything on a surfer is wet

		}
		const names = model.gltf.nodes.map( ( n ) => n.name );
		this.node = ( n ) => names.indexOf( 'Bip01 ' + n );
		this.body.add( model.group );
		this.model = model;

	}

	// Draws the surfer: bones, turn of the body on the board, and place( rotation ) for where it goes
	// once the joints are known. kind: changing it fades from the pose shown before
	showBody( dt, kind, bones, turn, place ) {

		if ( this.shown && this.shown.kind !== kind ) {

			this.from = this.shown;
			this.fade = 1;

		}

		this.fade = Math.max( 0, this.fade - dt / 0.5 );
		const k = this.fade > 0 ? smooth( 1 - this.fade ) : 1;
		if ( k < 1 ) {

			bones = mixBones( this.from.bones, bones, k );
			turn = this.from.turn.clone().slerp( turn, k );

		}

		this.body.quaternion.copy( turn );
		this.pose( bones );
		this.model.update( dt );
		const at = place( turn );
		if ( k < 1 ) at.lerpVectors( this.from.at, at, k );
		this.body.position.copy( at );
		this.shown = { kind, bones, turn: turn.clone(), at: at.clone() };

	}

	// a joint of the posed model, in board space but without the body's own offset
	joint( name, turn ) {

		const W = this.model.world, i = this.node( name ) * 16 + 12;
		return new Vector3( W[ i ], W[ i + 1 ], W[ i + 2 ] ).applyQuaternion( turn );

	}

	// bone -> direction in the model's own space (+Z is the chest, +X the left side, +Y up)
	pose( bones ) {

		const aim = new Map();
		for ( const [ bone, child, dir ] of bones ) aim.set( this.node( bone ), { child: this.node( child ), dir } );
		this.model.aim = aim;

	}

	poseProne() {

		const arm = ( s, p ) => v( s * 0.35, Math.cos( p ), Math.max( - 0.15, Math.sin( p ) ) * 0.9 );
		const moving = Math.hypot( this.vx, this.vz ) > 0.3;
		const p = moving ? this.phase : 0.9;
		return [
			[ 'Spine', 'Spine1', v( 0, 1, - 0.12 ) ],
			[ 'Neck', 'Head', v( 0, 0.7, - 0.75 ) ],
			[ 'L UpperArm', 'L Forearm', arm( 1, p ) ], [ 'L Forearm', 'L Hand', arm( 1, p + 0.5 ) ],
			[ 'R UpperArm', 'R Forearm', arm( - 1, p + Math.PI ) ], [ 'R Forearm', 'R Hand', arm( - 1, p + Math.PI + 0.5 ) ],
			[ 'L Thigh', 'L Calf', v( 0.08, - 1, 0 ) ], [ 'L Calf', 'L Foot', v( 0.02, - 1, - 0.08 ) ],
			[ 'R Thigh', 'R Calf', v( - 0.08, - 1, 0 ) ], [ 'R Calf', 'R Foot', v( - 0.02, - 1, - 0.08 ) ],
		];

	}

	// arms straight to sink the nose, then holding the rails with the chest on the deck
	poseDuck() {

		const t = this.duckT, press = smooth( Math.min( 1, t / 0.22 ) ) * ( 1 - 0.55 * smooth( Math.max( 0, Math.min( 1, ( t - 0.35 ) / 0.35 ) ) ) );
		return mixBones( this.poseProne(), this.posePress(), press * ( this.duckUp ? 1 - smooth( Math.min( 1, ( t - this.duckUp ) / 0.5 ) ) : 1 ) );

	}

	// hands flat on the deck beside the ribs, chest pushed up
	posePress() {

		// first person: planted further forward, where the lens can see them
		const arm = ( s ) => this.fpv ? [ v( s * 0.3, 0.75, 0.75 ), v( s * - 0.3, 0.9, 0.7 ) ] : [ v( s * 0.3, - 0.55, 0.75 ), v( s * - 0.42, 0.2, 1 ) ];
		const [ lu, lf ] = arm( 1 ), [ ru, rf ] = arm( - 1 );
		return [
			[ 'Spine', 'Spine1', v( 0, 0.85, - 0.55 ) ],
			[ 'Neck', 'Head', v( 0, 0.85, - 0.55 ) ],
			[ 'L UpperArm', 'L Forearm', lu ], [ 'L Forearm', 'L Hand', lf ],
			[ 'R UpperArm', 'R Forearm', ru ], [ 'R Forearm', 'R Hand', rf ],
			[ 'L Thigh', 'L Calf', v( 0.08, - 1, 0 ) ], [ 'L Calf', 'L Foot', v( 0.02, - 1, - 0.05 ) ],
			[ 'R Thigh', 'R Calf', v( - 0.08, - 1, 0 ) ], [ 'R Calf', 'R Foot', v( - 0.02, - 1, - 0.05 ) ],
		];

	}

	// weight on straight arms, hips high, knees drawn up under the chest
	poseTuck() {

		const leg = ( s, k ) => [ v( s * 0.22, 0.45 + k, 0.7 ), v( s * - 0.05, - 0.8, 0.5 ) ];
		const reach = this.fpv ? 0.9 : 0;
		const [ lt, lc ] = leg( 1, 0.15 ), [ rt, rc ] = leg( - 1, - 0.15 );
		return [
			[ 'Spine', 'Spine1', v( 0, 1, 0.05 ) ],
			[ 'Neck', 'Head', v( 0, 0.8, - 0.5 ) ],
			[ 'L Thigh', 'L Calf', lt ], [ 'L Calf', 'L Foot', lc ],
			[ 'R Thigh', 'R Calf', rt ], [ 'R Calf', 'R Foot', rc ],
			[ 'L UpperArm', 'L Forearm', v( 0.12, reach, 1 ) ], [ 'L Forearm', 'L Hand', v( - 0.05, 0.1 + reach, 1 ) ],
			[ 'R UpperArm', 'R Forearm', v( - 0.12, reach, 1 ) ], [ 'R Forearm', 'R Hand', v( 0.05, 0.1 + reach, 1 ) ],
		];

	}

	// feet just landed: folded low over the knees, hands leaving the deck
	poseCrouch() {

		return [
			[ 'Spine', 'Spine1', v( 0, 0.62, 0.78 ) ],
			[ 'Neck', 'Head', v( 0, 0.9, 0.3 ) ],
			[ 'L Thigh', 'L Calf', v( 0.6, 0.1, 0.8 ) ], [ 'L Calf', 'L Foot', v( 0.05, - 0.8, - 0.6 ) ],
			[ 'R Thigh', 'R Calf', v( - 0.6, 0.1, 0.8 ) ], [ 'R Calf', 'R Foot', v( - 0.05, - 0.8, - 0.6 ) ],
			[ 'L UpperArm', 'L Forearm', v( 0.6, - 0.75, 0.3 ) ], [ 'L Forearm', 'L Hand', v( 0.3, - 0.9, 0.3 ) ],
			[ 'R UpperArm', 'R Forearm', v( - 0.6, - 0.75, 0.3 ) ], [ 'R Forearm', 'R Hand', v( - 0.3, - 0.9, 0.3 ) ],
		];

	}

	// lean: toward the nose or tail, turn: -1..1 carving, low: 0..1 compression, sway: slow balance motion
	poseStand( lean, turn, low, sway ) {

		const w = sway * 0.12, k = low * 0.3;
		return [
			[ 'Spine', 'Spine1', v( lean + turn * 0.25, 0.85 - k * 0.7, 0.34 + k * 0.8 + Math.abs( turn ) * 0.12 ) ],
			[ 'Neck', 'Head', v( - turn * 0.2, 0.85, 0.5 ) ],
			[ 'L Thigh', 'L Calf', v( 0.55, - 0.5 + k, 0.65 + k ) ], [ 'L Calf', 'L Foot', v( 0.1, - 0.75, - 0.62 - k ) ],
			[ 'R Thigh', 'R Calf', v( - 0.55, - 0.55 + k, 0.6 + k ) ], [ 'R Calf', 'R Foot', v( - 0.1, - 0.75, - 0.55 - k ) ],
			[ 'L UpperArm', 'L Forearm', v( 0.85, - 0.4 + turn * 0.35 + w, 0.3 ) ], [ 'L Forearm', 'L Hand', v( 0.65, - 0.1 + turn * 0.3 + w, 0.7 ) ],
			[ 'R UpperArm', 'R Forearm', v( - 0.75, - 0.5 - turn * 0.35 - w, 0.15 ) ], [ 'R Forearm', 'R Hand', v( - 0.45, - 0.2 - turn * 0.25 - w, 0.85 ) ],
		];

	}

	// where the waves come from at a point, from the same field that drives them (bilinear)
	seaward( x, z ) {

		const f = this.app.shoreField, t = this.terrain;
		const n = f.res || Math.round( Math.sqrt( f.data.length / 4 ) );
		const fx = Math.max( 0, Math.min( n - 1.001, ( x - t.origin ) / t.size * n - 0.5 ) );
		const fz = Math.max( 0, Math.min( n - 1.001, ( z - t.origin ) / t.size * n - 0.5 ) );
		const i = Math.floor( fx ), j = Math.floor( fz ), u = fx - i, w = fz - j;
		const at = ( c ) => ( f.data[ ( j * n + i ) * 4 + c ] * ( 1 - u ) + f.data[ ( j * n + i + 1 ) * 4 + c ] * u ) * ( 1 - w )
			+ ( f.data[ ( ( j + 1 ) * n + i ) * 4 + c ] * ( 1 - u ) + f.data[ ( ( j + 1 ) * n + i + 1 ) * 4 + c ] * u ) * w;
		const dx = at( 1 ), dz = at( 2 ), e = Math.hypot( dx, dz );
		return e > 1e-3 ? { x: - dx / e, z: - dz / e } : this.sea;

	}

	// spray off the rails while riding, splashes from the arms while paddling
	throwSpray( dt ) {

		const spray = this.app.spray;
		if ( ! spray || this.state === 'wipe' || this.state === 'duck' ) return;
		const p = this.pos, h = this.heading, fx = Math.sin( h ), fz = Math.cos( h );
		const ride = this.state === 'ride' && this.rise > 1.5;
		const hard = ( this.state === 'ride' || this.state === 'pop' ) && this.riseT < PADDLE_IN;
		const speed = ride ? Math.hypot( this.along, this.vx, this.vz ) : Math.hypot( this.vx, this.vz );
		if ( speed < 0.8 ) return;
		this.sprayOwed += dt * ( ride ? 700 : hard ? 260 : 90 ) * Math.min( 2, speed / 5 );
		const n = Math.floor( this.sprayOwed );
		if ( n < 8 ) return;
		this.sprayOwed -= n;
		for ( const side of [ - 1, 1 ] ) {

			// behind the tail when riding, beside the shoulders when paddling
			const back = ride ? - 0.85 : 0.25, out = ride ? 0.22 : 0.45;
			const at = new Vector3( p.x + fx * back + fz * side * out, p.y + 0.08, p.z + fz * back - fx * side * out );
			const vel = new Vector3( fz * side * 1.1 - fx * speed * 0.15, ride ? 1.9 : 0.9, - fx * side * 1.1 - fz * speed * 0.15 );
			spray.emit( at, vel, n * 0.5, 0.0045, SPRAY.DROPLET, { spread: 1.2, jitter: 0.14, life: 1.0 } );
			if ( ! ride ) continue;
			const carve = Math.abs( this.turn );
			if ( carve > 0.25 && side === ( this.turn > 0 ? 1 : - 1 ) ) {

				const fan = new Vector3( fz * side * 3.2 - fx * 1.5, 2.6 + carve * 2, - fx * side * 3.2 - fz * 1.5 );
				spray.emit( at, fan, n * carve * 1.6, 0.006, SPRAY.LIGAMENT, { spread: 1.4, jitter: 0.2, life: 1.2 } );
				spray.emit( at, fan.multiplyScalar( 0.6 ), n * carve * 0.1, 0.18, SPRAY.MIST, { spread: 0.6, jitter: 0.2, life: 1.4 } );

			}
			spray.emit( at, vel, n * 0.12, 0.03, SPRAY.SPRAY, { spread: 1.0, jitter: 0.16, life: 0.6 } );
			spray.emit( at, vel.multiplyScalar( 0.4 ), n * 0.015, 0.22, SPRAY.MIST, { spread: 0.4, jitter: 0.15, life: 1.6 } );

		}

	}

	// heights from the last GPU read-back, at the points they were actually measured
	readLine() {

		const q = this.query, line = [];
		if ( ! q.cpuValid ) return line;
		// a late read-back shows the wave where it was: carry it on by the distance it ran since
		const late = Math.max( 0, Math.min( 0.8, G.time.value - q.resultTime - 0.07 ) );
		const run = late * Math.sqrt( 9.81 * Math.max( 0.5, - this.terrain.heightAt( this.pos.x, this.pos.z ) ) );
		for ( let i = 0; i < this.samples; i ++ ) {

			const k = ( this.slot + i ) * 4;
			const h = q.cpu[ k ];
			const x = q.resultInputs[ k ], z = q.resultInputs[ k + 1 ];
			// s: distance from the rider toward the open sea
			if ( Number.isFinite( h ) && z !== 0 ) line.push( { s: ( x - this.pos.x ) * this.sea.x + ( z - this.pos.z ) * this.sea.z - run, h } );

		}

		return line.sort( ( a, b ) => a.s - b.s );

	}

	crests( line ) {

		// smoothed: the top of a clean wave is broad, and a ripple on it is not a second crest
		const n = line.length, out = [];
		const h = line.map( ( p, i ) => ( line[ Math.max( 0, i - 1 ) ].h + 2 * p.h + line[ Math.min( n - 1, i + 1 ) ].h ) / 4 );
		for ( let i = 2; i < n - 2; i ++ ) {

			if ( h[ i ] < 0.22 ) continue;
			let top = true;
			for ( let j = Math.max( 0, i - 4 ); j <= Math.min( n - 1, i + 4 ) && top; j ++ ) top = h[ j ] < h[ i ] || j >= i && h[ j ] === h[ i ];
			if ( top && h[ i ] - Math.min( ...h.slice( Math.max( 0, i - 12 ), i ) ) > 0.18 ) out.push( line[ i ] );

		}

		return out;

	}

	requestLine() {

		const p = this.pos;
		for ( let i = 0; i < this.samples; i ++ ) this.query.setPoint( this.slot + i, p.x + this.sea.x * ( FROM + i * STEP ), p.z + this.sea.z * ( FROM + i * STEP ) );
		this.query.setPoint( this.front, p.x + this.sea.x * this.lookout, p.z + this.sea.z * this.lookout, true );

	}

	// whitewater where the rider is (0..1), from the point read back at the board
	whitewater() {

		const q = this.query, w = q.cpuValid ? q.cpu[ ( this.slot + this.samples ) * 4 + 1 ] : 0;
		return Number.isFinite( w ) ? w : 0;

	}

	// whitewater rolling in: seen further out, it is remembered until it has had time to arrive
	watchFoam( dt, depth ) {

		const q = this.query, w = q.cpuValid ? q.cpu[ this.front * 4 + 1 ] : 0;
		if ( w > 0.35 ) this.incoming = this.lookout / Math.sqrt( 9.81 * Math.max( 0.5, depth ) ) + 0.35;
		else this.incoming = Math.max( 0, this.incoming - dt );
		return this.incoming > 0;

	}

	// Duck dive: sink the nose, let the whitewater roll over, come up behind it
	duck() {

		const h = this.heading, moving = Math.hypot( this.vx, this.vz ) > 0.3;
		this.state = 'duck';
		this.duckT = 0;
		this.duckUp = 0; // when they started to rise
		this.duckPitch = 0;
		this.through = false; // whitewater has passed over them
		this.duckAz = moving && Math.cos( h - this.a0 ) > 0 ? h : this.a0; // always out to sea
		this.splash( 0.2 );

	}

	// hold: stay down. 'under' while it lasts, then 'up', or 'hit' when the whitewater caught them
	duckStep( dt, water, depth, hold ) {

		const p = this.pos;
		this.duckT += dt;
		this.watchFoam( dt, depth );
		const t = this.duckT, foam = this.whitewater() > 0.35;
		// nobody comes up into whitewater while there is breath left
		if ( ! this.duckUp && t > 0.75 && ( t > 3 || ! hold && ! foam && ! this.incoming ) ) this.duckUp = t;
		const under = this.duckUp ? 1 - smooth( Math.min( 1, ( t - this.duckUp ) / 0.55 ) ) : smooth( Math.min( 1, t / 0.45 ) );
		const down = under * Math.max( 0.3, Math.min( 1.15, depth - 0.5 ) );
		if ( dt > 0 ) this.duckPitch += ( Math.max( - 0.45, Math.min( 0.6, ( down - this.down ) / dt * 0.22 ) ) - this.duckPitch ) * Math.min( 1, dt * 14 );
		this.down = down;
		const speed = 1.3 + 0.9 * ( 1 - under );
		this.vx += ( Math.sin( this.duckAz ) * speed - this.vx ) * Math.min( 1, dt * 3 );
		this.vz += ( Math.cos( this.duckAz ) * speed - this.vz ) * Math.min( 1, dt * 3 );
		p.x += this.vx * dt;
		p.z += this.vz * dt;
		// down there the wave lifts them much less than what floats on it
		if ( Number.isFinite( water ) ) p.y += ( water - p.y ) * Math.min( 1, dt * ( 18 - 13 * under ) );
		if ( foam && down > 0.45 ) this.through = true;
		if ( down < 0.45 && ! this.through && this.knocked( dt, depth ) ) return 'hit';
		if ( ! this.duckUp || t < this.duckUp + 0.55 ) return 'under';
		this.state = 'paddle';
		this.down = this.duckPitch = 0;
		this.lastWater = undefined;
		this.rest = 0.5;
		if ( this.through ) this.calm = 1.2; // what is left behind the wave is only foam
		this.splash( 0.3 );
		return 'up';

	}

	// does the whitewater take them now? Lying or sitting it hits at once; standing there is a
	// moment to run for the open face
	knocked( dt, depth ) {

		this.calm = Math.max( 0, this.calm - dt );
		const inside = depth > 0.9 && ! this.calm && ! ( this.state === 'ride' && this.riseT < UP ) && this.whitewater() > 0.35;
		this.churn = inside ? this.churn + dt : Math.max( 0, this.churn - dt * 1.5 );
		return this.churn > ( this.state === 'ride' ? this.grit : 0.08 );

	}

	wipeOut() {

		this.state = 'wipe';
		this.wipeTime = this.churn = this.along = this.turn = this.steer = this.rise = 0;
		this.wipeSide = Math.random() < 0.5 ? - 1 : 1;
		const c = Math.sqrt( 9.81 * Math.max( 0.5, - this.terrain.heightAt( this.pos.x, this.pos.z ) ) );
		this.vx = - this.sea.x * c * 0.7;
		this.vz = - this.sea.z * c * 0.7;
		this.splash( 1 );

	}

	splash( k ) {

		if ( ! this.app.spray ) return;
		const at = new Vector3( this.pos.x, this.pos.y + 0.2, this.pos.z );
		this.app.spray.emit( at, new Vector3( this.vx * 0.5, 2.6 * k, this.vz * 0.5 ), 450 * k, 0.006, SPRAY.DROPLET, { spread: 2.4, jitter: 0.5, life: 1.1 } );
		this.app.spray.emit( at, new Vector3( this.vx * 0.5, 1.5 * k, this.vz * 0.5 ), 50 * k, 0.05, SPRAY.SPRAY, { spread: 1.4, jitter: 0.5, life: 0.8 } );

	}

	// dragged toward the beach under the whitewater, let go as it passes. true when it is over
	wipeStep( dt, water ) {

		const p = this.pos, before = this.wipeTime;
		this.wipeTime += dt;
		const t = this.wipeTime, floor = this.terrain.heightAt( p.x, p.z );
		const drag = Math.exp( - dt * ( floor > - 0.9 ? 6 : 0.9 ) );
		this.vx *= drag;
		this.vz *= drag;
		p.x += this.vx * dt;
		p.z += this.vz * dt;
		p.y += ( water - p.y ) * Math.min( 1, dt * 18 );
		const under = Math.sin( Math.PI * Math.min( 1, t / 2.2 ) );
		this.down = Math.max( 0, Math.min( 1.1, p.y - floor - 0.45 ) ) * under;
		if ( before < 2 && t >= 2 ) this.splash( 0.35 );
		if ( t < WIPE ) return false;
		this.state = 'paddle';
		this.vx = this.vz = this.down = this.incoming = 0;
		this.calm = 2;
		return true;

	}

	// limbs thrown about, then reaching for the board
	poseTumble() {

		const t = this.wipeTime * 7, k = Math.max( 0.25, 1 - this.wipeTime / WIPE );
		const s = ( a, b = 0 ) => Math.sin( t * a + b ) * k;
		return [
			[ 'Spine', 'Spine1', v( s( 0.5 ) * 0.4, 0.9, 0.25 + s( 0.7, 1 ) * 0.4 ) ],
			[ 'Neck', 'Head', v( s( 0.6, 2 ) * 0.3, 0.9, 0.1 ) ],
			[ 'L UpperArm', 'L Forearm', v( 0.8, 0.3 + s( 1 ), s( 0.8, 1 ) ) ], [ 'L Forearm', 'L Hand', v( 0.4, 0.5 + s( 1.1, 0.8 ), 0.4 + s( 0.9 ) ) ],
			[ 'R UpperArm', 'R Forearm', v( - 0.8, 0.3 + s( 0.9, 2.4 ), s( 1, 3 ) ) ], [ 'R Forearm', 'R Hand', v( - 0.4, 0.5 + s( 1, 3.1 ), 0.4 + s( 1.1, 2 ) ) ],
			[ 'L Thigh', 'L Calf', v( 0.3, - 0.8, 0.35 + s( 0.8, 0.5 ) * 0.7 ) ], [ 'L Calf', 'L Foot', v( 0.1, - 0.8, - 0.5 + s( 0.9 ) * 0.4 ) ],
			[ 'R Thigh', 'R Calf', v( - 0.3, - 0.8, 0.35 - s( 0.8, 0.5 ) * 0.7 ) ], [ 'R Calf', 'R Foot', v( - 0.1, - 0.8, - 0.5 - s( 0.9 ) * 0.4 ) ],
		];

	}

	// the board flips away on its leash while the surfer rolls under water beside it
	placeWipe( dt ) {

		const p = this.pos, t = this.wipeTime, side = this.wipeSide;
		this.slope = 0;
		this.float = 0.07;
		this.root.position.set( p.x, p.y + this.float, p.z );
		this.root.rotation.set( 0, this.heading, 0, 'YXZ' );
		const loose = Math.sin( Math.PI * Math.min( 1, t / WIPE ) );
		this.board.position.set( side * 1.3 * loose, 0.12 * loose, - 0.5 * loose );
		this.board.rotation.set( - 0.7 * loose * Math.cos( t * 2.2 ), side * 1.3 * loose, side * Math.PI * 2 * smooth( Math.min( 1, t / 1.5 ) ), 'YXZ' );
		if ( ! this.model ) return;
		const over = Math.PI * 2 * smooth( Math.min( 1, t / 1.9 ) );
		const turn = euler( over, side * 0.6 * loose, side * 0.9 * loose ).multiply( PRONE );
		// back on the surface face down, reaching for the board
		const bones = mixBones( this.poseTumble(), this.poseProne(), smooth( Math.max( 0, Math.min( 1, ( t - 1.4 ) / 0.8 ) ) ) );
		this.showBody( dt, 'wipe', bones, turn, ( q ) => this.joint( 'Pelvis', q ).multiplyScalar( - 1 ).add( new Vector3( 0, 0.02 - this.down, - 0.1 - 0.7 * smooth( Math.max( 0, t - WIPE + 1 ) ) ) ) );
		// seen from inside, the tumbling body would only black out the view
		for ( const m of this.model.meshes ) m.visible = ! this.fpv;

	}

	// the same pop-up with no wave to push: two strokes, up, a short glide, and down again
	popUp() {

		this.state = 'pop';
		this.riseT = 0;
		this.phase = 0.4;
		this.face = 2;
		this.popAz = this.heading;

	}

	// off the back of the wave: still standing, slowing down, then lying on the board again
	kickOut() {

		const { sea, along } = this;
		this.vx = this.vx * 0.4 + sea.z * along;
		this.vz = this.vz * 0.4 - sea.x * along;
		this.along = 0;
		this.state = 'pop';
		this.riseT = SINK - 0.4;
		this.popAz = this.heading;

	}

	// steer: -1..1, positive turns left. true when lying on the board again
	popStep( dt, steer ) {

		this.riseT += dt;
		const t = this.riseT;
		this.popAz = this.fpv ? this.heading : this.popAz + steer * dt * ( t > UP ? 1.1 : 0.5 );
		this.steer = 0;
		const speed = t < PADDLE_IN ? 3.4 : 3.4 * Math.exp( ( PADDLE_IN - t ) * 0.55 );
		this.vx += ( Math.sin( this.popAz ) * speed - this.vx ) * Math.min( 1, dt * 4 );
		this.vz += ( Math.cos( this.popAz ) * speed - this.vz ) * Math.min( 1, dt * 4 );
		if ( t < SINK + DOWN ) return false;
		this.state = 'paddle';
		return true;

	}

	takeOff( gap, dir ) {

		// a wave that arrives under someone already getting up just carries them on
		if ( this.state !== 'pop' ) this.riseT = 0;
		else this.riseT = Math.min( this.riseT, UP );
		this.state = 'ride';
		this.gap = this.face = gap; // eased onto the face while paddling in
		this.phase = 0.4;
		if ( this.rise < 1.5 ) this.stance = dir;
		this.dir = this.line = dir;
		this.push = this.steer = this.omega = 0;
		this.glide = Math.max( 0, - this.vx * this.sea.x - this.vz * this.sea.z ); // speed toward the beach
		this.along = this.vx * this.sea.z - this.vz * this.sea.x;
		this.rideTime = 0;
		this.lost = 0;

	}

	// side: -1..1 along the crest, fwd: -1..1 down (+) or up (-) the face.
	// The board only goes where it points: dropping down the face gains speed, climbing and hard
	// turns spend it, and every change of line is a carve that takes time.
	rideStep( dt, line, crests, depth, side, fwd ) {

		const p = this.pos, sx = this.sea.x, sz = this.sea.z;
		// follow the crest at the shallow-water wave speed, correct from the heights
		const c = Math.sqrt( 9.81 * Math.max( 0.5, depth ) );
		const near = crests.filter( ( k ) => Math.abs( k.s - this.gap ) < 2.5 )
			.sort( ( a, b ) => Math.abs( a.s - this.gap ) - Math.abs( b.s - this.gap ) )[ 0 ];
		if ( near ) this.gap += ( near.s - this.gap ) * Math.min( 1, dt * 7 );
		this.lost = near || ! line.length ? 0 : this.lost + dt;
		// a tap leans, a held key commits
		this.push += ( side - this.push ) * Math.min( 1, dt * 8 );
		this.steer += ( fwd - this.steer ) * Math.min( 1, dt * 8 );
		if ( Math.abs( this.push ) > 0.3 ) this.line = Math.sign( this.push );
		// the wave picks the board up over a moment: until it is as fast, the crest gains on it
		this.glide += ( c - this.glide ) * Math.min( 1, dt * 3.5 );
		this.gap -= ( c - this.glide ) * dt;
		if ( this.riseT > PADDLE_IN + 0.8 ) this.carveStep( dt, c );
		else {

			// straight in until the feet are down
			this.along -= this.along * Math.min( 1, dt * 3 );
			this.speed = Math.hypot( c, this.along );
			this.theta = Math.atan2( this.along, c );
			this.omega = 0;
			this.face += ( clamp( this.face, 1.5, 2.4 ) - this.face ) * Math.min( 1, dt * 2.5 );
			this.face = Math.min( this.face, Math.max( 1.3, this.gap ) );

		}

		// shoreward with the wave (closing on the wanted spot on its face) and along the crest
		const fix = ( this.gap - this.face ) * Math.min( 1, dt * 8 );
		this.gap -= fix;
		this.vx = - sx * this.glide;
		this.vz = - sz * this.glide;
		p.x += this.vx * dt + sx * fix + sz * this.along * dt;
		p.z += this.vz * dt + sz * fix - sx * this.along * dt;

	}

	// c: speed of the wave. Steers the angle of the board; its place on the face follows from that
	carveStep( dt, c ) {

		const drive = Math.max( 0, this.push * this.line ), down = this.steer;
		// wanted speed down the face, easing off before the foot and the lip; left alone, the board
		// settles back to the middle
		let drop = down > 0 ? down * 1.6 * clamp( ( LOW - this.face ) / 0.6, 0, 1 ) : down * 2 * clamp( ( this.face - HIGH ) / 0.5, 0, 1 );
		const rest = clamp( this.face, 1.6, 2.5 ) - this.face;
		drop += rest * 1.5 * ( 1 - Math.min( 1, Math.abs( down ) ) );
		const aim = this.line * Math.acos( clamp( ( c + drop ) / Math.max( this.speed, 1 ), 0.27, 1 ) );
		const swing = clamp( ( aim - this.theta ) * 4.5, - 2.5, 2.5 );
		this.omega += ( swing - this.omega ) * Math.min( 1, dt * 9 );
		this.theta = clamp( this.theta + this.omega * dt, - 1.35, 1.35 );
		if ( Math.abs( this.theta ) > 0.12 ) this.dir = Math.sign( this.theta );

		// out on the flat in front there is nothing left to slide down
		const was = this.face;
		let fall = this.speed * Math.cos( this.theta ) - c;
		if ( fall > 0 ) fall *= clamp( ( LOW + 0.3 - was ) / 0.9, 0, 1 );
		this.face = clamp( was + fall * dt, HIGH - 0.05, LOW + 0.4 );
		const fell = dt > 0 ? ( this.face - was ) / dt : 0;
		// the face is steep near the top and runs out flat at the foot
		const steep = 0.45 * clamp( ( LOW + 0.5 - this.face ) / 1.6, 0.15, 1 );
		const cruise = Math.hypot( c, 3.6 + 3 * drive ), lag = cruise - this.speed;
		const push = 9.81 * steep * fell * 2.1 / Math.max( this.speed, 1 ) + lag * ( lag > 0 ? 1.8 : 0.6 ) - 0.22 * this.omega * this.omega;
		this.speed = clamp( this.speed + push * dt, c, cruise + 3 );
		this.along = this.speed * Math.sin( this.theta );

	}

	// lying or sitting on the water: the read-back is ~0.07 s old and the easing adds as much again,
	// so on a wave that lifts fast the board would run under; aim where the surface is going
	floatOn( dt, water ) {

		if ( ! Number.isFinite( water ) || dt <= 0 ) return;
		const v = Math.max( - 2.5, Math.min( 2.5, ( water - ( this.lastWater ?? water ) ) / dt ) );
		this.lastWater = water;
		this.lift = ( this.lift || 0 ) + ( v - ( this.lift || 0 ) ) * Math.min( 1, dt * 10 );
		this.pos.y += ( water + this.lift * 0.1 - this.pos.y ) * Math.min( 1, dt * 18 );

	}

	rideHeight( dt, line ) {

		const p = this.pos;
		// The read-back is a few frames old and the face is steep: read the profile where this
		// point of the wave was then (seaward by speed x latency), under the whole board.
		const z = Math.hypot( this.vx, this.vz ) * 0.07;
		const mid = profile( line, z ), ends = ( profile( line, z - 0.5 ) + profile( line, z + 0.5 ) ) / 2;
		// the board bridges a hollow a little, it doesn't hover over it
		const deck = mid + Math.max( 0, Math.min( 0.08, ends - mid ) ) + 0.04;
		p.y += ( deck - p.y ) * Math.min( 1, dt * ( deck > p.y ? 45 : 14 ) );

	}

	placeRider( dt, line ) {

		if ( this.state === 'wipe' ) return this.placeWipe( dt );
		this.board.position.set( 0, 0, 0 );
		this.board.rotation.set( 0, 0, 0 );
		const p = this.pos, ride = this.state === 'ride', pop = this.state === 'pop', duck = this.state === 'duck';
		const lag = ride ? Math.hypot( this.vx, this.vz ) * 0.07 : 0;
		const rises = line.length > 1 ? Math.max( - 0.7, Math.min( 0.7, ( profile( line, lag + 0.7 ) - profile( line, lag - 0.7 ) ) / 1.4 ) ) : 0;
		this.slope = ( this.slope || 0 ) + ( rises - ( this.slope || 0 ) ) * Math.min( 1, dt * 10 );
		// turn the board smoothly; idle surfers swing back to face the beach
		const target = ride ? this.a0 + Math.PI - this.theta : this.fpv ? this.a0 + this.yaw : duck ? this.duckAz : Math.hypot( this.vx, this.vz ) > 0.3 ? Math.atan2( this.vx, this.vz ) : this.a0 + Math.PI;
		const turn = Math.atan2( Math.sin( target - this.heading ), Math.cos( target - this.heading ) );
		this.heading += turn * Math.min( 1, dt * ( ride ? 16 : this.fpv ? 20 : this.agile ) );
		const heading = this.heading;
		if ( ride ) this.riseT += dt;
		this.rise = ride || pop && this.riseT < SINK ? riseAt( this.riseT ) : pop ? 3 * ( 1 - smooth( Math.min( 1, ( this.riseT - SINK ) / DOWN ) ) ) : 0;
		this.float = ( this.float ?? 0.04 ) + ( ( ride && this.rise > 1 ? - 0.01 : this.fpv ? 0.1 : 0.04 ) - ( this.float ?? 0.04 ) ) * Math.min( 1, dt * 6 );
		this.root.position.set( p.x, p.y + this.float - ( duck ? this.down : 0 ), p.z );
		// bank the board into a carve: the faster it goes and the tighter it turns, the further over
		const carve = ride ? clamp( - this.omega * this.speed / 15, - 1, 1 ) : pop && this.rise > 2 ? Math.max( - 1, Math.min( 1, turn * 3 ) ) : 0;
		this.turn += ( carve - this.turn ) * Math.min( 1, dt * ( ride ? 10 : 5 ) );
		// front foot to drop, back foot to climb; folded through a turn, tall on a straight line
		this.weight += ( ( ride ? this.steer : 0 ) - this.weight ) * Math.min( 1, dt * 6 );
		const fold = Math.min( 1, Math.abs( this.turn ) * 0.9 + Math.abs( this.weight ) * 0.25 + ( ride ? Math.max( 0, 1.9 - this.face ) * 0.5 : 0 ) );
		this.crouch += ( fold - this.crouch ) * Math.min( 1, dt * 7 );
		// the board lies on the face: nose up or down it, and one rail higher when running along it
		const d = heading - this.a0;
		this.root.rotation.set( ( duck ? this.duckPitch : 0 ) - Math.atan( this.slope * Math.cos( d ) ), heading, - this.turn * 0.5 - Math.atan( this.slope * Math.sin( d ) ) * 0.7, 'YXZ' );
		if ( ! this.model ) return;
		this.clock += dt;
		if ( ( ride || pop ) && this.riseT < PADDLE_IN ) this.phase += dt * 10; // strokes to catch it
		const lying = () => new Vector3( 0, 0.2, - 0.95 );
		// one kind from the first stroke on: a fade here would hide the push off the deck
		if ( this.rise === 0 ) this.showBody( dt, ride || pop ? 'ride' : 'prone', duck ? this.poseDuck() : this.poseProne(), PRONE, lying );
		else {

			const r = this.rise, standing = euler( 0, this.stance * Math.PI / 2, 0 );
			// the body comes round and forward while the feet are swept under it
			const crouched = euler( 0.35, this.stance * 1.15, 0, 'YXZ' );
			const stand = () => this.poseStand( ( 0.08 - 0.24 * this.weight ) * this.stance, this.turn * this.stance, this.crouch, Math.sin( this.clock * 2.3 ) + 0.4 * Math.sin( this.clock * 5.1 ) );
			const bones = r < 1 ? mixBones( this.poseProne(), this.posePress(), r )
				: r < 1.5 ? mixBones( this.posePress(), this.poseTuck(), r * 2 - 2 )
					: r < 2 ? mixBones( this.poseTuck(), this.poseCrouch(), r * 2 - 3 )
					: r < 3 ? mixBones( this.poseCrouch(), stand(), r - 2 ) : stand();
			const turn = r <= 1.5 ? PRONE : r < 2 ? PRONE.clone().slerp( crouched, r * 2 - 3 ) : r < 3 ? crouched.slerp( standing, r - 2 ) : standing;
			this.showBody( dt, 'ride', bones, turn, ( q ) => {

				const palms = () => this.joint( 'L Hand', q ).add( this.joint( 'R Hand', q ) ).multiplyScalar( 0.5 );
				if ( r <= 1 ) {

					this.planted = palms().add( lying() );
					return lying();

				}
				// weight over the middle of the board, soles on the deck
				const L = this.joint( 'L Foot', q ), R = this.joint( 'R Foot', q );
				const on = new Vector3( - ( L.x + R.x ) / 2, 0.14 - Math.min( L.y, R.y ), - ( L.z + R.z ) / 2 );
				if ( r >= 2 ) return on;
				// the hands stay planted while the legs come through under them
				const hop = this.planted ? palms().multiplyScalar( - 1 ).add( this.planted ) : lying();
				if ( r > 1.5 ) hop.lerp( on, smooth( r * 2 - 3 ) );
				return hop;

			} );

		}

		// first person: the lens sits where the head is, so don't draw it
		for ( const m of this.model.meshes ) m.visible = ! this.fpv || m.name !== 'skinned:head';

	}

}

// water height s metres to sea of the rider, between the measured points
function profile( line, s ) {

	let i = 1;
	while ( i < line.length - 1 && line[ i ].s < s ) i ++;
	const a = line[ i - 1 ], b = line[ i ];
	return a.h + ( b.h - a.h ) * Math.max( 0, Math.min( 1, ( s - a.s ) / ( b.s - a.s || 1 ) ) );

}

// blends two poses bone by bone (both name the same bones)
function mixBones( a, b, t ) {

	return a.map( ( [ bone, child, dir ] ) => [ bone, child, dir.clone().lerp( b.find( ( k ) => k[ 0 ] === bone )[ 2 ], t ).normalize() ] );

}

// a real shortboard outline: pointed nose with rocker, soft rails, squash tail, three fins
const LENGTH = 2.1, TAIL = - 1.0;
const OUTLINE = [ 0.13, 0.19, 0.235, 0.262, 0.272, 0.265, 0.243, 0.205, 0.15, 0.085, 0.006 ]; // half widths, tail to nose
function halfWidth( t ) {

	const x = Math.max( 0, Math.min( 0.9999, t ) ) * ( OUTLINE.length - 1 ), i = Math.floor( x ), f = x - i;
	const p = ( k ) => OUTLINE[ Math.max( 0, Math.min( OUTLINE.length - 1, k ) ) ];
	const a = p( i - 1 ), b = p( i ), c = p( i + 1 ), d = p( i + 2 );
	return 0.5 * ( 2 * b + ( c - a ) * f + ( 2 * a - 5 * b + 4 * c - d ) * f * f + ( 3 * b - a - 3 * c + d ) * f * f * f );

}

const rocker = ( t ) => 0.13 * Math.pow( Math.max( 0, t - 0.55 ) / 0.45, 2 ) + 0.04 * Math.pow( Math.max( 0, 0.3 - t ) / 0.3, 2 );
const thick = ( t ) => 0.012 + 0.05 * Math.pow( Math.sin( Math.PI * ( 0.06 + t * 0.9 ) ), 0.7 );
const deckY = ( t, u ) => rocker( t ) + thick( t ) * 0.62 * Math.pow( Math.max( 0, 1 - Math.pow( Math.abs( u ), 2.6 ) ), 0.5 );

// loft between tail and nose; point( t, v ) gives a vertex, v runs round or across the section
function loft( nt, nv, point, t0 = 0, t1 = 1 ) {

	const pos = [], idx = [];
	for ( let i = 0; i <= nt; i ++ ) for ( let j = 0; j <= nv; j ++ ) pos.push( ...point( t0 + ( t1 - t0 ) * i / nt, j / nv ) );
	for ( let i = 0; i < nt; i ++ ) for ( let j = 0; j < nv; j ++ ) {

		const a = i * ( nv + 1 ) + j, b = a + nv + 1;
		idx.push( a, a + 1, b, a + 1, b + 1, b );

	}

	const g = new BufferGeometry();
	g.setAttribute( 'position', new Float32BufferAttribute( pos, 3 ) );
	g.setIndex( idx );
	g.computeVertexNormals();
	return g;

}

// bare skin by texture region: the hands on the body texture, all but the cap on the head texture
export const MALE_HANDS = 'in.uv.y > 0.83 && ( in.uv.x < 0.24 || in.uv.x > 0.76 )';
export const FEMALE_HANDS = 'in.uv.y < 0.232 && ( in.uv.x < 0.213 || in.uv.x > 0.787 )';
const CAP = '( ( in.uv.y < 0.28 && ( in.uv.x < 0.33 || in.uv.x > 0.65 ) ) || ( in.uv.y > 0.8 && in.uv.x > 0.2 ) || ( in.uv.y > 0.7 && in.uv.x > 0.28 ) )';

// suit and cap: optional colours ( linear r, g, b ) over the shared textures
export const surferLook = ( hands, suit = null, cap = null ) => ( { name } ) => {

	if ( name === 'body' ) return wetSurfer( hands, suit ? `if ( !( ${ hands } ) ) { s.albedo = s.albedo * 0.5 + vec3f( ${ suit } ); }` : '' );
	if ( name === 'head' ) return wetSurfer( hands === MALE_HANDS ? `!${ CAP }` : 'true', cap ? `if ( ${ CAP } ) { s.albedo *= vec3f( ${ cap } ); }` : '' );
	return {};

};

export function buildBoard( hull = 0xe9e6da, stripe = 0x0f6f7a ) {

	const at = ( t ) => TAIL + t * LENGTH;
	// a strip lying on the deck between u0 and u1 (fractions of the half width)
	const onDeck = ( u0, u1, t0, t1, lift, opts ) => prepare( loft( 40, 8, ( t, v ) => {

		const u = u1 + ( u0 - u1 ) * v;
		return [ u * halfWidth( t ), deckY( t, u ) + lift, at( t ) ];

	}, t0, t1 ), opts );
	const parts = [
		// hull: flatter underneath, domed deck, thin rails
		prepare( loft( 64, 40, ( t, v ) => {

			const a = - v * Math.PI * 2, c = Math.cos( a ), sn = Math.sin( a );
			const u = Math.sign( c ) * Math.pow( Math.abs( c ), 0.7 );
			const y = sn >= 0 ? deckY( t, u ) : rocker( t ) - thick( t ) * 0.38 * Math.pow( - sn, 0.6 );
			return [ u * halfWidth( t ), y, at( t ) ];

		} ), { color: hull, rough: 0.12 } ),
		onDeck( - 0.014, 0.014, 0.02, 0.97, 0.0015, { color: 0x6b4a2a, rough: 0.2 } ), // stringer
		onDeck( 0.72, 0.84, 0.06, 0.88, 0.0012, { color: stripe, rough: 0.15 } ),
		onDeck( - 0.84, - 0.72, 0.06, 0.88, 0.0012, { color: stripe, rough: 0.15 } ),
		onDeck( - 0.66, - 0.05, 0.03, 0.27, 0.004, { color: 0x202427, rough: 0.9, pattern: 4 } ), // traction pad
		onDeck( 0.05, 0.66, 0.03, 0.27, 0.004, { color: 0x202427, rough: 0.9, pattern: 4 } ),
	];
	for ( const [ x, z, h ] of [ [ 0, - 0.9, 0.14 ], [ - 0.17, - 0.7, 0.11 ], [ 0.17, - 0.7, 0.11 ] ] ) {

		// swept fin, drawn from both sides
		for ( const side of [ - 1, 1 ] ) parts.push( prepare( loft( 8, 8, ( t, v ) => {

			const chord = 0.13 * Math.sqrt( 1 - t * 0.9 );
			return [ x + side * 0.006 * ( 1 - t ) * Math.sin( Math.PI * v ), - 0.02 - t * h, z - t * 0.09 + chord * ( side > 0 ? v - 0.5 : 0.5 - v ) ];

		} ), { color: 0x14181b, rough: 0.2 } ) );

	}

	return mergePrepared( parts );

}
