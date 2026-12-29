// The other surfers at the home break. They wait sitting on their boards, take waves in turn,
// paddle back out, and react to the player letting them go or dropping in on them.
import { Vector3, Quaternion } from '../engine/index.js';
import { SPRAY } from '../fx/Spray.js';
import { Rider, v } from './Rider.js';
import { Etiquette, YOU, THEM } from './Etiquette.js';

const SAMPLES = 24; // up to 11 m out to sea
const WAVE_TIME = 7; // s from a wave reaching the lineup until it is settled whose it was
const NEAR = 45; // the player is part of this lineup within this distance

const SAY = {
	thanks: [ '谢谢让浪!', '谢啦,下一道你的!', '讲究!' ],
	angry: [ '喂!这是我的浪!', '别抢浪啊!', '懂不懂规矩!' ],
	yours: [ '这道你的,上!', '轮到你了,走走走!', '你来你来!' ],
	hostile: [ '你抢我的,我也抢你的!', '不等你了!' ],
	cheer: [ '漂亮!', '好浪!', '呜呼——!' ],
	missed: [ '怎么不走?可惜了', '下次大胆点!' ],
};
const pick = ( list ) => list[ Math.floor( Math.random() * list.length ) ];

// recolours the shared wetsuit (not the hands) and the cap, both by texture region
const tint = ( hands, suit, cap = null ) => ( { name } ) => {

	if ( name === 'body' ) return { surface: `if ( !( ${ hands } ) ) { s.albedo = s.albedo * 0.5 + vec3f( ${ suit } ); }` };
	if ( name === 'head' && cap ) return { surface: `if ( ( in.uv.y < 0.28 && ( in.uv.x < 0.33 || in.uv.x > 0.65 ) ) || ( in.uv.y > 0.8 && in.uv.x > 0.2 ) || ( in.uv.y > 0.7 && in.uv.x > 0.28 ) ) { s.albedo *= vec3f( ${ cap } ); }` };
	return {};

};
const M = 'in.uv.y > 0.83 && ( in.uv.x < 0.24 || in.uv.x > 0.76 )', F = 'in.uv.y < 0.232 && ( in.uv.x < 0.213 || in.uv.x > 0.787 )';

// at: metres along the crest from the player's spot, out: metres to sea of it (in view while waiting)
const CAST = [
	{ name: '小鹿', at: 4.5, out: 5, file: 'surfer-f', look: tint( F, '0.0, 0.06, 0.085' ), board: [ 0xf0d9a8, 0xc4472b ] },
	{ name: '阿海', at: - 5.5, out: 7.5, file: 'surfer', look: tint( M, '0.012, 0.03, 0.12', '0.1, 0.16, 0.42' ), board: [ 0xdfe8ea, 0x1d4f9c ] },
	{ name: '老陈', at: 9.5, out: 10, file: 'surfer', look: tint( M, '0.05, 0.006, 0.005', '0.5, 0.06, 0.05' ), board: [ 0xe8c24a, 0x3a2a1c ] },
];

class Local extends Rider {

	constructor( app, cast, home ) {

		super( app, 'local-' + cast.name, SAMPLES, 0, cast.board );
		this.name = cast.name;
		this.home = home;
		this.pos.copy( home );
		this.state = 'sit';
		this.wave = false; // told to take the next wave
		this.lastRide = 0;
		this.chasing = 0;
		this.gesture = null;
		this.gestureT = 0;
		this.speechT = 0;
		this.clock = Math.random() * 9;
		this.a0 = this.heading = Math.atan2( this.seaward( home.x, home.z ).x, this.seaward( home.x, home.z ).z );
		this.loadRider( cast.file, cast.look ).catch( ( e ) => console.error( 'surfer load failed', e ) );
		this.tag = document.createElement( 'div' );
		this.tag.style.cssText = 'position:absolute;left:0;top:0;text-align:center;font:600 13px system-ui;color:#fff;text-shadow:0 1px 3px rgba(0,0,0,.8);white-space:nowrap;will-change:transform';
		this.bubble = document.createElement( 'div' );
		this.bubble.style.cssText = 'padding:6px 12px;margin-bottom:4px;border-radius:14px;background:rgba(255,255,255,.94);color:#10202c;font-size:14px;text-shadow:none';
		this.label = document.createElement( 'div' );
		this.label.textContent = cast.name;
		this.tag.append( this.bubble, this.label );

	}

	get atHome() {

		return this.state === 'sit' && Math.hypot( this.pos.x - this.home.x, this.pos.z - this.home.z ) < 4;

	}

	say( text, gesture = null, t = 3.5 ) {

		this.bubble.textContent = text;
		this.speechT = t;
		this.gesture = gesture;
		this.gestureT = gesture ? t : 0;

	}

	// off the wave: the board shoots out and the surfer goes in with a splash
	stopRide( splash = false ) {

		if ( splash && this.app.spray ) {

			const at = new Vector3( this.pos.x, this.pos.y + 0.2, this.pos.z );
			this.app.spray.emit( at, new Vector3( 0, 3.2, 0 ), 500, 0.006, SPRAY.DROPLET, { spread: 2.4, jitter: 0.5, life: 1.2 } );
			this.app.spray.emit( at, new Vector3( 0, 1.8, 0 ), 60, 0.05, SPRAY.SPRAY, { spread: 1.4, jitter: 0.5, life: 0.8 } );

		}

		this.state = 'paddle';
		this.vx = this.vz = this.along = 0;

	}

	update( dt, player, time ) {

		const p = this.pos, q = this.query;
		const water = q.cpuValid ? q.cpu[ ( this.slot + SAMPLES ) * 4 ] : 0;
		const depth = - this.terrain.heightAt( p.x, p.z );
		const sea = this.seaward( p.x, p.z );
		const want = Math.atan2( sea.x, sea.z );
		this.a0 += Math.atan2( Math.sin( want - this.a0 ), Math.cos( want - this.a0 ) ) * Math.min( 1, dt * 2 );
		this.sea = { x: Math.sin( this.a0 ), z: Math.cos( this.a0 ) };
		const line = this.readLine(), crests = this.crests( line );
		this.clock += dt;
		this.gestureT -= dt;
		this.speechT -= dt;

		if ( this.state === 'ride' ) {

			this.rideTime += dt;
			this.rideStep( dt, line, crests, depth, this.dir, Math.sin( this.rideTime * 1.7 ) );
			if ( this.rideTime > this.rideFor || depth < 1.1 || ( this.lost > 2 && depth > 5 ) ) this.stopRide();
			else if ( this.knocked( dt, depth ) ) this.wipeOut();
			else if ( line.length > 1 ) this.rideHeight( dt, line );

		} else if ( this.state === 'wipe' ) this.wipeStep( dt, Number.isFinite( water ) ? water : p.y );
		else {

			let tx = 0, tz = 0, speed = 0;
			const back = crests.filter( ( c ) => c.s > - 0.3 )[ 0 ];
			const dx = this.home.x - p.x, dz = this.home.z - p.z, far = Math.hypot( dx, dz );
			if ( this.wave && back && back.s < 9 ) this.chasing = 1.2;
			this.chasing = this.wave ? this.chasing - dt : 0; // keeps paddling through a missed reading
			if ( this.chasing > 0 ) {

				// turn round and paddle for it
				this.state = 'paddle';
				tx = - this.sea.x;
				tz = - this.sea.z;
				speed = 1.6;
				if ( back && back.s < 2.3 ) {

					const side = ( player.pos.x - p.x ) * this.sea.z - ( player.pos.z - p.z ) * this.sea.x;
					this.wave = false;
					this.lastRide = time;
					this.rideFor = 7 + Math.random() * 4;
					this.takeOff( back.s, this.openSide() || ( side > 0 ? - 1 : 1 ) );

				}

			} else if ( far > ( this.state === 'sit' ? 3 : 0.8 ) ) {

				this.state = 'paddle';
				tx = dx / far;
				tz = dz / far;
				speed = Math.min( 3.4, 0.6 + far );

			} else this.state = 'sit';

			if ( this.state !== 'ride' ) {

				// keep off the player's board
				const ox = p.x - player.pos.x, oz = p.z - player.pos.z, gap = Math.hypot( ox, oz ) || 1;
				if ( gap < 2.2 && player.state !== 'ride' ) {

					tx += ox / gap * 1.2;
					tz += oz / gap * 1.2;
					speed = Math.max( speed, 1.2 );

				}

				this.vx += ( tx * speed - this.vx ) * Math.min( 1, dt * 3 );
				this.vz += ( tz * speed - this.vz ) * Math.min( 1, dt * 3 );
				p.x += this.vx * dt;
				p.z += this.vz * dt;
				this.phase += dt * ( 2 + Math.hypot( this.vx, this.vz ) * 1.8 );
				if ( Number.isFinite( water ) ) p.y += ( water - p.y ) * Math.min( 1, dt * 18 );
				if ( this.knocked( dt, depth ) ) this.wipeOut();

			}

		}

		this.requestLine();
		q.setPoint( this.slot + SAMPLES, p.x, p.z, true );
		if ( this.state === 'sit' ) this.placeSitting( dt, player );
		else this.placeRider( dt, line );
		if ( this.state === 'ride' && Math.hypot( p.x - player.pos.x, p.z - player.pos.z ) < 90 ) this.throwSpray( dt );

	}

	placeSitting( dt, player ) {

		const p = this.pos, busy = this.gestureT > 0;
		const target = busy ? Math.atan2( player.pos.x - p.x, player.pos.z - p.z ) : this.a0 + Math.sin( this.clock * 0.3 ) * 0.25;
		this.heading += Math.atan2( Math.sin( target - this.heading ), Math.cos( target - this.heading ) ) * Math.min( 1, dt * 2.5 );
		this.turn = 0;
		this.root.position.set( p.x, p.y + 0.02, p.z );
		this.root.rotation.set( - 0.06 + Math.sin( this.clock * 1.3 ) * 0.03, this.heading, Math.sin( this.clock * 0.9 ) * 0.04, 'YXZ' );
		if ( ! this.model ) return;
		const g = busy ? this.gesture : null, w = Math.sin( this.clock * 9 );
		const up = [ v( 0.25, - 0.9, 0.35 ), v( - 0.1, - 0.5, 0.8 ), v( - 0.25, - 0.9, 0.35 ), v( 0.1, - 0.5, 0.8 ) ];
		if ( g === 'wave' ) {

			up[ 2 ] = v( - 0.7, 0.6, 0.25 );
			up[ 3 ] = v( - 0.15 + w * 0.35, 1, 0.1 );

		} else if ( g === 'angry' ) {

			up[ 0 ] = v( 0.8, 0.2 + w * 0.2, 0.5 );
			up[ 1 ] = v( 0.35, 0.9, 0.35 + w * 0.2 );
			up[ 2 ] = v( - 0.8, 0.2 + w * 0.2, 0.5 );
			up[ 3 ] = v( - 0.35, 0.9, 0.35 + w * 0.2 );

		} else if ( g === 'point' ) {

			up[ 2 ] = v( - 0.25, 0.05 + w * 0.08, 1 );
			up[ 3 ] = v( - 0.05, 0.08 + w * 0.08, 1 );

		}

		const bones = [
			[ 'Spine', 'Spine1', v( 0, 1, 0.1 ) ], [ 'Neck', 'Head', v( 0, 0.95, 0.25 ) ],
			[ 'L Thigh', 'L Calf', v( 0.62, - 0.25, 0.7 ) ], [ 'L Calf', 'L Foot', v( 0.12, - 1, - 0.1 ) ],
			[ 'R Thigh', 'R Calf', v( - 0.62, - 0.25, 0.7 ) ], [ 'R Calf', 'R Foot', v( - 0.12, - 1, - 0.1 ) ],
			[ 'L UpperArm', 'L Forearm', up[ 0 ] ], [ 'L Forearm', 'L Hand', up[ 1 ] ],
			[ 'R UpperArm', 'R Forearm', up[ 2 ] ], [ 'R Forearm', 'R Hand', up[ 3 ] ],
		];
		this.showBody( dt, 'sit', bones, new Quaternion(), ( q ) => new Vector3( 0, 0.17 - this.joint( 'Pelvis', q ).y, - 0.3 ) );

	}

	// name and speech over the head
	placeTag( camera, first ) {

		const s = new Vector3( this.pos.x, this.pos.y + ( this.state === 'ride' ? 2.0 : this.state === 'sit' ? 1.15 : 0.7 ), this.pos.z );
		const far = s.distanceTo( camera.position );
		const ahead = s.clone().applyMatrix4( camera.matrixWorldInverse ).z < - 0.5;
		s.project( camera );
		const show = ahead && far < 80 && Math.abs( s.x ) < 1.1 && Math.abs( s.y ) < 1.1;
		this.tag.style.display = show ? '' : 'none';
		if ( ! show ) return;
		this.bubble.style.visibility = this.speechT > 0 ? '' : 'hidden';
		this.label.textContent = first ? `▼ ${ this.name } · 优先` : this.name;
		this.label.style.color = first ? '#ffd76a' : '#fff';
		// keep a speech bubble on the screen
		const half = this.speechT > 0 ? this.tag.offsetWidth / 2 + 6 : 0;
		const x = Math.max( half, Math.min( innerWidth - half, ( s.x + 1 ) / 2 * innerWidth ) );
		this.tag.style.transform = `translate(${ x.toFixed( 1 ) }px,${ ( ( 1 - s.y ) / 2 * innerHeight ).toFixed( 1 ) }px) translate(-50%,-100%)`;

	}

}

export class Lineup {

	constructor( app, player ) {

		this.app = app;
		this.player = player;
		this.rules = new Etiquette();
		this.time = 0;
		this.center = player.pos.clone();
		const sea = player.seaward( this.center.x, this.center.z );
		// the wave as it arrives at the lineup, whoever is riding
		this.probe = Object.assign( Object.create( Rider.prototype ), {
			app, query: app.query, terrain: app.terrainData, samples: SAMPLES, pos: this.center, sea,
			slot: app.query.allocate( 'lineup', SAMPLES ),
		} );
		this.locals = CAST.map( ( c ) => {

			const p = new Vector3( this.center.x + sea.z * c.at + sea.x * c.out, 0, this.center.z - sea.x * c.at + sea.z * c.out );
			return new Local( app, c, p );

		} );
		this.live = 0; // s left of the wave now passing the lineup
		this.holder = null; // whose wave it is; null: the player's
		this.last = null; // how the previous wave went
		this.wave = { dropIn: false, playerUp: false, went: false };
		this.toast = '';
		this.toastT = 0;

		this.ui = document.createElement( 'div' );
		this.ui.id = 'surf-social';
		this.ui.style.cssText = 'position:fixed;inset:0;z-index:29;pointer-events:none;overflow:hidden';
		this.panel = document.createElement( 'div' );
		this.panel.style.cssText = 'position:absolute;top:calc(14px + env(safe-area-inset-top));left:50%;transform:translateX(-50%);padding:8px 18px;border-radius:16px;background:rgba(5,15,25,.55);color:#fff;font:14px/1.5 system-ui;text-align:center;white-space:nowrap';
		this.who = document.createElement( 'div' );
		this.who.style.cssText = 'font-weight:700;font-size:16px';
		this.meter = document.createElement( 'div' );
		this.panel.append( this.who, this.meter );
		this.ui.append( this.panel, ...this.locals.map( ( l ) => l.tag ) );
		document.body.appendChild( this.ui );
		this.giveTurn();

	}

	// the player relative to the lineup: out = metres to sea of it
	where() {

		const p = this.player.pos, s = this.probe.sea, dx = p.x - this.center.x, dz = p.z - this.center.z;
		return { out: dx * s.x + dz * s.z, dist: Math.hypot( dx, dz ) };

	}

	// whose wave the player would be dropping in on; nobody's, away from the lineup
	get priority() {

		return this.where().dist < NEAR ? this.holder : null;

	}

	get playerWaiting() {

		return ( this.player.state === 'paddle' || this.player.state === 'pop' ) && this.where().dist < NEAR;

	}

	giveTurn() {

		for ( const l of this.locals ) l.wave = false;
		this.wave = { dropIn: false, playerUp: false, went: false };
		const free = this.locals.filter( ( l ) => l.atHome ).sort( ( a, b ) => a.lastRide - b.lastRide );
		this.holder = this.rules.turn === THEM ? free[ 0 ] || null : null;
		if ( this.holder ) this.holder.wave = true;
		else if ( this.playerWaiting && free.length ) {

			const near = this.closest( free );
			if ( this.rules.hostile ) {

				near.wave = true;
				near.say( pick( SAY.hostile ), 'angry' );

			} else if ( this.time > 1 ) near.say( pick( SAY.yours ), 'point' );

		}

	}

	closest( list ) {

		const p = this.player.pos, d = ( l ) => Math.hypot( l.pos.x - p.x, l.pos.z - p.z );
		return [ ...list ].sort( ( a, b ) => d( a ) - d( b ) )[ 0 ];

	}

	// the player stood up: was that wave free?
	playerTookOff() {

		const { out, dist } = this.where();
		if ( dist > NEAR ) return;
		// well inside, with nothing passing the lineup: still on the wave before
		const old = ! this.live && out < - 6;
		if ( old && ! this.last ) return;
		const wave = old ? this.last.wave : this.wave, holder = old ? this.last.holder : this.holder;
		wave.playerUp = true;
		if ( ! holder || wave.dropIn ) return;
		if ( old && holder.state !== 'ride' ) return; // nobody left on it
		wave.dropIn = true;
		holder.wave = false;
		if ( holder.state === 'ride' ) holder.stopRide( true );
		holder.say( pick( SAY.angry ), 'angry', 5 );
		this.rules.droppedIn();
		this.flash( `抢了${ holder.name }的浪 · 口碑 −2`, '#ff8d7a' );

	}

	flash( text, color ) {

		this.toast = text;
		this.toastColor = color;
		this.toastT = 4;

	}

	settle() {

		const { wave, holder, player } = this;
		if ( holder ) {

			if ( wave.went && ! wave.dropIn && ! wave.playerUp && this.playerWaiting ) {

				this.rules.yielded();
				this.flash( `让浪给${ holder.name } · 口碑 +1`, '#9df0b4' );
				const other = this.closest( this.locals.filter( ( l ) => l !== holder ) );
				( holder.state === 'ride' ? holder : other ).say( pick( SAY.thanks ), 'wave' );

			}

		} else if ( wave.playerUp && player.state === 'ride' && ! this.rules.hostile ) this.closest( this.locals ).say( pick( SAY.cheer ), 'wave' );
		else if ( ! wave.playerUp && this.playerWaiting && ! this.rules.hostile ) this.closest( this.locals ).say( pick( SAY.missed ) );
		this.last = { wave, holder };
		// nobody took it: the turn stays where it was
		if ( ! holder || wave.went || wave.dropIn ) this.rules.next();
		this.giveTurn();

	}

	update( dt ) {

		for ( const l of this.locals ) l.update( dt, this.player, this.time );
		if ( this.holder && this.holder.state === 'ride' ) this.wave.went = true;
		const near = this.probe.crests( this.probe.readLine() ).some( ( c ) => c.s > - 0.5 && c.s < 9 );
		this.probe.requestLine();
		// nobody goes until the player is in the water
		const started = ! document.querySelector( '.tw-root.is-starting, #loader:not(.tw-hidden)' );
		if ( ! started ) this.locals.forEach( ( l ) => { l.wave = false; } );
		else if ( ! this.time ) this.giveTurn();
		if ( ! started ) return;
		this.time += dt;
		if ( this.live ) {

			this.live = Math.max( 0, this.live - dt );
			if ( ! this.live ) this.settle();

		} else {

			// the player is away on their turn: somebody else has it. Everyone was out: ask again
			if ( ! this.holder && ( ! this.playerWaiting && ! this.wave.playerUp || this.rules.turn === THEM ) ) {

				const free = this.locals.find( ( l ) => l.atHome );
				if ( free ) {

					this.rules.turn = THEM;
					this.giveTurn();

				}

			}

			if ( near ) this.live = WAVE_TIME;

		}

		this.toastT -= dt;
		this.draw();

	}

	draw() {

		this.app.camera.updateMatrixWorld( true );
		for ( const l of this.locals ) l.placeTag( this.app.camera, l === this.holder );
		const show = this.where().dist < NEAR * 1.6;
		this.panel.style.display = show ? '' : 'none';
		if ( ! show ) return;
		const r = this.rules, flash = this.toastT > 0;
		this.who.textContent = flash ? this.toast : this.holder ? `这道浪:${ this.holder.name }优先` : '这道浪:轮到你';
		this.who.style.color = flash ? this.toastColor : this.holder ? '#ffd76a' : '#9df0b4';
		this.meter.textContent = `口碑 ${ r.respect > 0 ? '+' : r.respect < 0 ? '−' : '' }${ Math.abs( r.respect ) } ${ r.level } · 让浪 ${ r.yields } · 抢浪 ${ r.dropIns }`;

	}

}
