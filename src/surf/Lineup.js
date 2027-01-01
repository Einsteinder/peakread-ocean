// The other surfers at the home break. They wait sitting on their boards, take waves in turn,
// paddle back out, and react to the player letting them go or dropping in on them.
import { Vector3, Quaternion } from '../engine/index.js';
import { SPRAY } from '../fx/Spray.js';
import { Rider, v, surferLook, MALE_HANDS, FEMALE_HANDS } from './Rider.js';
import { peelSide } from './Spots.js';
import { Etiquette, YOU, THEM } from './Etiquette.js';

const SAMPLES = 36; // up to 20 m out to sea
const WAVE_TIME = 7; // s from a wave reaching the lineup until it is settled whose it was
const NEAR = 45; // the player is part of this lineup within this distance

const SAY = {
	thanks: [ 'Thanks for the wave!', 'Cheers, next one is yours!', 'Classy!' ],
	angry: [ 'Hey! That was my wave!', 'Don\'t drop in!', 'Know the rules!' ],
	yours: [ 'This one is yours, go!', 'Your turn, go go go!', 'You take it!' ],
	hostile: [ 'You took mine, I take yours!', 'Not waiting for you!' ],
	cheer: [ 'Nice!', 'Great wave!', 'Woohoo!' ],
	small: [ 'Too small, not going', 'No push in it, yours if you want', 'Next one' ],
	missed: [ 'Why didn\'t you go?', 'Be bolder next time!' ],
};
const pick = ( list ) => list[ Math.floor( Math.random() * list.length ) ];

// at: metres along the crest from the player's spot, out: metres to sea of it (in view while waiting)
const CAST = [
	{ name: 'Lulu', at: 4.5, out: 5, file: 'surfer-f', look: surferLook( FEMALE_HANDS, '0.0, 0.06, 0.085' ), board: [ 0xf0d9a8, 0xc4472b ] },
	{ name: 'Kai', at: - 5.5, out: 7.5, file: 'surfer', look: surferLook( MALE_HANDS, '0.012, 0.03, 0.12', '0.1, 0.16, 0.42' ), board: [ 0xdfe8ea, 0x1d4f9c ] },
	{ name: 'Chen', at: 9.5, out: 10, file: 'surfer', look: surferLook( MALE_HANDS, '0.05, 0.006, 0.005', '0.5, 0.06, 0.05' ), board: [ 0xe8c24a, 0x3a2a1c ] },
];

class Local extends Rider {

	constructor( app, cast, home, spot ) {

		super( app, 'local-' + cast.name, SAMPLES, 0, cast.board );
		this.name = cast.name;
		this.home = home; // where they wait
		this.spot = spot; // where they take off
		this.pos.copy( home );
		this.state = 'sit';
		this.wave = false; // told to take the next wave
		this.lastRide = 0;
		this.chase = null; // the wave they are paddling for: { t, s, lost }
		this.passed = false; // let the wave now arriving go: too small to ride
		this.wait = 0; // seconds with the turn and nothing to go for
		this.creep = 0; // metres moved further in because of it
		this.flat = 0; // seconds riding with no wave under the board
		this.agile = 3;
		this.grit = 1.4; // they have ridden whitewater before
		this.lookout = 5;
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

	// picks the wave to go for early enough to turn and paddle, and gives up one that got away
	watch( dt, line, crests ) {

		const c = this.chase;
		if ( ! this.wave ) {

			this.chase = null;
			return;

		}

		const best = crests.filter( ( k ) => k.s > - 0.5 && k.s < ( c ? c.s + 1.5 : 13 ) )
			.sort( ( a, b ) => this.relief( line, b ) - this.relief( line, a ) )[ 0 ];
		if ( c ) {

			c.t += dt;
			c.lost = best ? 0 : c.lost + dt;
			if ( best ) c.s = best.s;
			const weak = best && best.s < 3.4 && this.relief( line, best ) < this.enough; // never stood up
			if ( weak ) this.passed = true;
			if ( weak || c.lost > 0.5 || c.t > 5 || c.s < 0.4 ) this.chase = null;

		} else if ( best && best.s > 6 ) {

			// it is still building out there: start for it early, a set wave shows by now
			if ( this.relief( line, best ) > this.enough * 0.4 ) {

				this.chase = { t: 0, s: best.s, lost: 0 };
				this.passed = false;

			} else if ( best.s < 8 && ! this.passed ) {

				this.passed = true;
				if ( this.speechT < - 6 ) this.say( pick( SAY.small ), null, 2.5 );

			}

		}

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

		this.kickOut();
		this.calm = 1.5; // over the back, clear of the whitewater

	}

	// height of a crest over the water in front of it
	relief( line, crest ) {

		let low = crest.h;
		for ( const p of line ) if ( p.s < crest.s && p.s > crest.s - 7 ) low = Math.min( low, p.h );
		return crest.h - low;

	}

	// worth going for: a real wall of water, by the standard of this beach
	get enough() {

		return Math.max( 0.35, Math.min( 1.1, this.app.shore.amplitude.value * 0.8 ) );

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
			// the wave has run out under them: nobody slides on over flat water
			const top = line.filter( ( k ) => Math.abs( k.s - this.gap ) < 2.5 ).sort( ( a, b ) => b.h - a.h )[ 0 ];
			const pushed = ! top || this.relief( line, top ) > this.enough * 0.55 || this.whitewater() > 0.3;
			this.flat = pushed ? Math.max( 0, this.flat - dt * 2 ) : this.flat + dt;
			if ( this.rideTime > this.rideFor || depth < 1.1 || this.lost > 1 || this.flat > 0.6 ) this.stopRide();
			else if ( this.knocked( dt, depth ) ) this.wipeOut();
			else if ( line.length > 1 ) this.rideHeight( dt, line );

		} else if ( this.state === 'wipe' ) this.wipeStep( dt, Number.isFinite( water ) ? water : p.y );
		else if ( this.state === 'pop' ) {

			this.popStep( dt, 0 );
			p.x += this.vx * dt;
			p.z += this.vz * dt;
			this.floatOn( dt, water );
			if ( this.knocked( dt, depth ) ) this.wipeOut();

		} else if ( this.state === 'duck' ) {

			if ( this.duckStep( dt, water, depth, false ) === 'hit' ) this.wipeOut();

		} else if ( this.watchFoam( dt, depth ) && ! this.chase && depth > 1.3 && ! this.calm ) this.duck();
		else {

			let tx = 0, tz = 0, speed = 0;
			// whoever has the turn waits a little further in, where the wave stands up
			const goal = this.wave ? this.spot : this.home;
			// nothing stands up here: edge in to where it does
			this.wait = this.wave && ! this.chase ? this.wait + dt : 0;
			if ( this.wait > 14 ) this.creep = Math.min( 6, this.creep + dt * 0.5 );
			const inside = this.wave ? this.creep : 0;
			const dx = goal.x - this.sea.x * inside - p.x, dz = goal.z - this.sea.z * inside - p.z, far = Math.hypot( dx, dz );
			this.watch( dt, line, crests );
			if ( this.chase ) {

				// swing the board round, then paddle: speed comes only once it points at the beach
				const aligned = Math.max( 0, - Math.cos( this.heading - this.a0 ) );
				this.state = 'paddle';
				tx = - this.sea.x;
				tz = - this.sea.z;
				speed = 3.3 * aligned * aligned;
				this.phase += dt * 5 * aligned; // hard strokes
				if ( this.chase.s < 2.8 && aligned > 0.93 && Math.hypot( this.vx, this.vz ) > 2 ) {

					this.wave = false;
					this.lastRide = time;
					this.rideFor = 7 + Math.random() * 4;
					this.flat = 0;
					this.takeOff( this.chase.s, peelSide( player.spot, p.x ) );
					this.chase = null;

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
				this.floatOn( dt, water );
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
		this.root.position.set( p.x, p.y - 0.02, p.z );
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
		this.label.textContent = first ? `▼ ${ this.name } · priority` : this.name;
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
		// where the wave can be caught and still runs ahead of the whitewater: [ along, out ] from the player's spot
		const [ along, out ] = player.spot?.takeOff ?? [ null, 4 ];
		this.locals = CAST.map( ( c ) => {

			const p = new Vector3( this.center.x + sea.z * c.at + sea.x * c.out, 0, this.center.z - sea.x * c.at + sea.z * c.out );
			const at = along ?? c.at;
			const spot = new Vector3( this.center.x + sea.z * at + sea.x * out, 0, this.center.z - sea.x * at + sea.z * out );
			return new Local( app, c, p, spot );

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

		return this.where().dist < NEAR && ! this.holder?.passed ? this.holder : null;

	}

	get playerWaiting() {

		return ( this.player.state === 'paddle' || this.player.state === 'pop' || this.player.state === 'duck' ) && this.where().dist < NEAR;

	}

	giveTurn() {

		for ( const l of this.locals ) l.wave = l.passed = false;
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
		if ( ! holder || wave.dropIn || holder.passed ) return; // one they let go is free
		if ( old && holder.state !== 'ride' ) return; // nobody left on it
		wave.dropIn = true;
		holder.wave = false;
		if ( holder.state === 'ride' ) holder.stopRide( true );
		holder.say( pick( SAY.angry ), 'angry', 5 );
		this.rules.droppedIn();
		this.flash( `Dropped in on ${ holder.name } · respect −2`, '#ff8d7a' );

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
				this.flash( `Gave way to ${ holder.name } · respect +1`, '#9df0b4' );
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
		for ( const l of this.locals ) l.placeTag( this.app.camera, l === this.priority );
		const show = this.where().dist < NEAR * 1.6;
		this.panel.style.display = show ? '' : 'none';
		if ( ! show ) return;
		const r = this.rules, flash = this.toastT > 0;
		this.who.textContent = flash ? this.toast : this.holder?.passed ? `${ this.holder.name } is not going · it is yours` : this.holder ? `This wave: ${ this.holder.name } has priority` : 'This wave: your turn';
		this.who.style.color = flash ? this.toastColor : this.priority ? '#ffd76a' : '#9df0b4';
		this.meter.textContent = `Respect ${ r.respect > 0 ? '+' : r.respect < 0 ? '−' : '' }${ Math.abs( r.respect ) } ${ r.level } · gave way ${ r.yields } · dropped in ${ r.dropIns }`;

	}

}
