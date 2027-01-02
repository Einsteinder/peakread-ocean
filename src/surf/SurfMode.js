// PeakRead surfing on top of Tidewater's shore waves (MIT, see LICENSE): paddle, catch, ride.
import { vegParams } from '../world/vegetation/VegNodes.js';
import { Vector3 } from '../engine/index.js';
import { Rider, PADDLE_IN } from './Rider.js';
import { Lineup } from './Lineup.js';
import { SPOT_X, applyWave, currentSpot, peelSide, rememberSpot } from './Spots.js';
import { SpotMenu } from './SpotMenu.js';
import { TouchPad, PhonePicture } from './Touch.js';
import { G } from '../engine/render/Frame.js';

const SAMPLES = 40; // water heights read along the wave's travel line
const MAX_DEPTH = 14; // the shore waves fade into open-ocean chop beyond this depth

export class SurfMode extends Rider {

	constructor( app ) {

		super( app, 'surf', SAMPLES, 1 );
		this.input = app.input;
		this.camera = app.camera;
		const spot = this.spot = app.spot || currentSpot();
		rememberSpot( spot );
		applyWave( app.shore, spot );
		if ( Number( app.qs.get( 'wave' ) ) ) app.shore.amplitude.value = Number( app.qs.get( 'wave' ) );
		app.settings.timeOfDay = Number( app.qs.get( 'time' ) ) || spot.time;
		app.settings.sunAzimuth = spot.azimuth; // the low sun stands over the open sea: waves are lit from behind
		this.dress( spot );
		app.updateSun();
		app.post.params.warmth.value = spot.warmth;
		app.post.params.bloom.value = 0.07;
		if ( app.haze ) app.haze.density.value = spot.haze; // salt haze hanging in the light
		// most of these waves crumble from the crest: no sheet of water thrown clear of the face
		app.breakers.mesh.visible = spot.lip;

		// wait just outside the place where the bigger waves break
		const outside = 3.46 * Math.pow( app.shore.amplitude.value, 0.8 );
		let z = - 45;
		while ( z < 140 && this.terrain.heightAt( SPOT_X, z ) > - outside ) z += 0.5;
		this.lineupZ = z;
		this.pos.set( SPOT_X, 0, z );
		this.sprint = 0;
		this.best = 0;
		this.camOff = new Vector3( 0.5, 2.2, - 6.4 );
		this.lookOff = new Vector3( 0, 0.5, 3.5 );
		this.anchorY = 0;
		this.yaw = 0; // camera orbit set with the mouse
		this.pitch = 0;
		this.zoom = 1;
		this.lookIdle = 0;
		this.fpv = false; // first person view, toggled with V
		this.message = 'Click to capture the mouse · WASD to paddle · left click to pop up when a wave reaches you · C to duck dive · V for first person';
		this.messageT = 8;

		this.loadRider( 'surfer' ).catch( ( e ) => console.error( 'surfer load failed', e ) );

		this.hud = document.createElement( 'div' );
		this.hud.id = 'surf-hud';
		this.hud.style.cssText = 'position:fixed;left:50%;bottom:28px;transform:translateX(-50%);z-index:30;padding:8px 16px;border-radius:20px;background:rgba(5,15,25,.55);color:#fff;font:14px system-ui;pointer-events:none;white-space:nowrap';
		document.body.appendChild( this.hud );
		this.buildChurn();
		const css = document.createElement( 'style' );
		css.textContent = 'body.surf #fps, body.surf .tw-root > *:not(.tw-start) { display:none !important } body:has(.tw-root.is-starting) :is(#surf-hud, #surf-touch, #surf-social, #spot-open), body:has(#loader:not(.tw-hidden)) :is(#surf-hud, #surf-touch, #surf-social, #spot-open) { display:none }';
		document.head.appendChild( css );
		document.body.classList.add( 'surf' );
		if ( matchMedia( '(pointer: coarse)' ).matches ) this.buildTouchControls();
		this.bindPointer();
		// the start card belongs to the island game: retitle it for surfing
		const card = document.querySelector( '.tw-start' );
		if ( card ) {

			card.querySelector( '.tw-start-title' ).textContent = 'PEAKREAD OCEAN';
			card.querySelector( '.tw-start-cta span:last-child' ).textContent = 'Click to start surfing';
			card.querySelector( '.tw-start-keys' ).innerHTML = this.touch ? '<span>Left stick to paddle, right buttons to pop up and dive</span>' : '<span><kbd>Mouse</kbd>Look / wheel zooms</span><span><kbd>Left click</kbd>Pop up</span><span><kbd>Right click</kbd>Sprint</span><span><kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd>Paddle / steer</span><span><kbd>Shift</kbd>Sprint</span><span><kbd>Space</kbd>Pop up</span><span><kbd>C</kbd>Duck dive</span><span><kbd>V</kbd>First person</span><span><kbd>R</kbd>Back to lineup</span><span><kbd>Q</kbd>Get off</span><span><kbd>Esc</kbd>Change spot</span>';

		}
		this.menu = new SpotMenu( spot, () => this.input.requestLock() );
		if ( ! this.touch ) this.menu.button();
		if ( card ) card.querySelector( '.tw-start-cta' ).before( this.menu.strip( () => {} ) );
		this.lineup = new Lineup( app, this );
		window.__surf = this;

	}

	// water, sand and rock of the spot, and the island furniture that does not belong there
	dress( spot ) {

		const { app } = this, game = app.game;
		G.waterAbsorption.value.set( ...spot.absorption );
		G.waterScattering.value.set( ...spot.scattering );
		if ( app.clouds ) app.clouds.coverage.value = spot.clouds;
		const ground = app.terrain.params;
		ground.sandTint.value.set( ...spot.sand );
		ground.rockTint.value.set( ...spot.rock );
		ground.reefOn.value = 0;
		ground.dry.value = vegParams.fields.dry.value = spot.dry;
		const hide = [ spot.coral ? null : app.reef.group, game.stand.group, game.stand.vendor.group, game.chandlery.group, game.chandlery.vendor.group, game.display.mesh ];
		hide.push( app.boat.group );
		for ( const o of hide ) if ( o ) o.visible = false;

	}

	// left click takes off once the pointer is captured; a finger dragged on the sea turns the camera
	bindPointer() {

		const input = this.input, dom = input.dom;
		// a captured pointer freezes touch coordinates, and a phone has no mouse to capture
		if ( this.touch ) input.requestLock = () => {};
		dom.addEventListener( 'mousedown', ( e ) => {

			if ( e.button === 0 && input.locked ) input.pressed.add( 'Space' );

		} );
		dom.style.touchAction = 'none';
		let finger = null;
		dom.addEventListener( 'pointerdown', ( e ) => {

			if ( e.pointerType === 'touch' && ! finger ) finger = { id: e.pointerId, x: e.clientX, y: e.clientY };

		} );
		dom.addEventListener( 'pointermove', ( e ) => {

			if ( e.pointerId !== finger?.id ) return;
			input.look.x += ( e.clientX - finger.x ) * 1.6;
			input.look.y += ( e.clientY - finger.y ) * 1.6;
			finger.x = e.clientX;
			finger.y = e.clientY;

		} );
		for ( const t of [ 'pointerup', 'pointercancel' ] ) dom.addEventListener( t, ( e ) => {

			if ( e.pointerId === finger?.id ) finger = null;

		} );

	}

	// mouse look and wheel zoom; while riding the camera drifts back behind the rider when left alone
	steerCamera( dt ) {

		const look = this.input.consumeLook(), wheel = this.input.consumeWheel();
		this.yaw -= look.x * 0.0025;
		this.yaw = Math.atan2( Math.sin( this.yaw ), Math.cos( this.yaw ) );
		this.pitch = Math.max( - 0.4, Math.min( 0.9, this.pitch + look.y * 0.002 ) );
		this.zoom = Math.max( 0.55, Math.min( 2.2, this.zoom * Math.pow( 1.1, wheel ) ) );
		this.lookIdle = look.x || look.y ? 0 : this.lookIdle + dt;
		if ( this.state === 'ride' && this.lookIdle > 2.5 ) {

			const k = Math.pow( 0.25, dt );
			this.yaw *= k;
			this.pitch *= k;

		}

	}

	buildTouchControls() {

		this.touch = true;
		this.pad = new TouchPad( this.input );
		this.picture = new PhonePicture( this.app );
		this.message = 'Stick to paddle · tap Pop up when a wave reaches you · tap Dive under whitewater';

	}

	say( text, t = 3 ) {

		this.message = text;
		this.messageT = t;

	}

	update( dt ) {

		const inp = this.input, q = this.query, p = this.pos;
		const water = q.cpuValid ? q.cpu[ ( this.slot + SAMPLES ) * 4 ] : 0;
		const surfaceY = Number.isFinite( water ) ? water : 0;
		const depth = - this.terrain.heightAt( p.x, p.z );
		const sea = this.seaward( p.x, p.z );
		const want = Math.atan2( sea.x, sea.z );
		this.a0 += Math.atan2( Math.sin( want - this.a0 ), Math.cos( want - this.a0 ) ) * Math.min( 1, dt * 2 );
		this.sea = { x: Math.sin( this.a0 ), z: Math.cos( this.a0 ) };
		const sx = this.sea.x, sz = this.sea.z;
		const line = this.readLine();
		const crests = this.crests( line );
		const behind = crests.filter( ( c ) => c.s > - 0.3 )[ 0 ];
		const axis = ( neg, pos ) => ( inp.down( pos ) ? 1 : 0 ) - ( inp.down( neg ) ? 1 : 0 );
		this.steerCamera( dt );
		if ( inp.hit( 'KeyN' ) ) this.menu.open ? this.menu.back() : this.menu.show();
		if ( inp.hit( 'KeyV' ) ) {

			this.fpv = ! this.fpv;
			this.yaw = this.state === 'ride' ? 0 : this.yaw;
			this.pitch = 0;
			this.say( this.fpv ? 'First person' : 'Third person', 2 );

		}
		if ( inp.hit( 'KeyR' ) ) {

			this.state = 'paddle';
			p.set( SPOT_X, p.y, this.lineupZ );
			this.vx = this.vz = this.along = this.yaw = this.pitch = 0;
			this.say( 'Back at the lineup', 2 );

		}
		this.rest = Math.max( 0, this.rest - dt );
		this.rolling = this.state === 'paddle' && this.watchFoam( dt, depth ) && depth > 0.9 && ! this.calm; // whitewater about to arrive
		const strafe = axis( 'KeyA', 'KeyD' ), fwd = axis( 'KeyS', 'KeyW' );
		// along the wave, screen right: the sign flips when the camera is turned round to the beach
		const viewAz = this.yaw + ( this.fpv && this.state === 'ride' ? this.heading - this.a0 : 0 );
		// kept while a key is held: turning the view or the board never swaps the keys mid-carve
		const stick = inp.stick, sx1 = stick ? stick.x : strafe, sy1 = stick ? stick.y : fwd;
		if ( ! this.facing || this.facedFpv !== this.fpv || Math.hypot( sx1, sy1 ) < 0.05 ) this.facing = Math.cos( viewAz ) >= 0 ? 1 : - 1;
		this.facedFpv = this.fpv;
		const side = - sx1 * this.facing, down = - sy1 * this.facing; // W is up the screen: up the face, seen from the beach

		const inSpot = !! behind && behind.s < 5.5 && depth > 0.9 && depth < MAX_DEPTH;
		this.ready = inSpot && this.state === 'paddle';
		// free water everywhere: only the sand itself stops the board (sliding along it)
		const dry = ( x, z ) => { const h = this.terrain.heightAt( x, z ); return h > - 0.3 && h > this.terrain.heightAt( p.x, p.z ); };
		if ( this.state === 'paddle' && inp.hit( 'KeyC' ) && ! this.rest ) {

			if ( depth < 1.2 ) this.say( 'Too shallow to dive', 2 );
			else this.duck();

		}

		if ( this.state === 'duck' ) {

			this.sprint = 0;
			const x = p.x, z = p.z, how = this.duckStep( dt, surfaceY, depth, inp.down( 'KeyC' ) );
			if ( dry( p.x, p.z ) ) p.set( x, p.y, z );
			if ( how === 'hit' ) this.fall( 'Too late, the whitewater got you! Dive half a second sooner' );
			else if ( how === 'up' ) this.say( this.through ? 'Made it under! Keep paddling out' : 'Back up · dive when the whitewater is almost on you', 2.5 );

		} else if ( this.state === 'paddle' ) {

			// paddle relative to the camera: W goes where it looks. Holding fast paddle in open
			// water builds up, so a distant break is reachable
			const fast = inp.down( 'ShiftLeft' ) || inp.rightDown;
			this.sprint = fast && depth > 3 && ( strafe || fwd ) ? this.sprint + dt : 0;
			const speed = fast ? 3.6 + Math.min( 5.4, Math.max( 0, this.sprint - 1 ) * 2.5 ) : 2.2;
			const az = this.a0 + this.yaw, s = Math.sin( az ), c = Math.cos( az ), n = Math.hypot( strafe, fwd ) || 1;
			this.vx += ( ( s * fwd - c * strafe ) / n * speed - this.vx ) * Math.min( 1, dt * 4 );
			this.vz += ( ( c * fwd + s * strafe ) / n * speed - this.vz ) * Math.min( 1, dt * 4 );
			if ( ! dry( p.x + this.vx * dt, p.z ) ) p.x += this.vx * dt;
			if ( ! dry( p.x, p.z + this.vz * dt ) ) p.z += this.vz * dt;
			this.phase += dt * ( 2 + Math.min( 4, Math.hypot( this.vx, this.vz ) ) * 1.8 );
			if ( inp.hit( 'Space' ) || this.eager ) {

				this.eager = false;
				if ( this.ready ) {

					this.catchWave( behind, side, 'Paddle hard, catch it!' );

				} else {

					// getting up works anywhere; without a wave it is only a short glide
					this.popUp();
					this.say( depth <= 0.9 ? 'Up! Too shallow for a wave here, paddle out a little' : depth >= MAX_DEPTH ? 'Up! Too deep for a wave here, paddle toward the beach' : 'Up! No wave yet, this won\'t last long', 3.2 );

				}

			}

			if ( this.knocked( dt, depth ) ) this.fall( 'Knocked off by whitewater! Let it pass, then climb back on' );

		} else if ( this.state === 'pop' ) {

			this.sprint = 0;
			const x = p.x, z = p.z, over = this.popStep( dt, - strafe );
			const nx = x + this.vx * dt, nz = z + this.vz * dt;
			if ( ! dry( nx, z ) ) p.x = nx;
			if ( ! dry( p.x, nz ) ) p.z = nz;
			if ( over ) this.say( 'No wave to push you, lying back down', 2 );
			// it only picks up a board pointing with it
			else if ( inSpot && Math.cos( this.heading - this.a0 ) < 0.2 ) this.catchWave( behind, side, 'Here it comes, stay on your feet!' );
			else if ( this.knocked( dt, depth ) ) this.fall( 'Knocked off by whitewater! Let it pass, then climb back on' );

		} else if ( this.state === 'wipe' ) {

			if ( inp.hit( 'Space' ) ) this.eager = true; // pressed under water: get up as soon as the board is back
			if ( this.wipeStep( dt, surfaceY ) ) {

				this.say( 'Back on the board · paddle out, away from the breaking waves' );

			}

		} else {

			const before = this.rideTime;
			this.rideTime += dt;
			if ( before < PADDLE_IN && this.rideTime >= PADDLE_IN ) {

				// screen left or right of the side that is still open
				const right = this.dir * this.facing < 0;
				this.say( `Up! The wave is open on the ${ right ? 'right' : 'left' }: ${ this.touch ? `push the stick ${ right ? 'right' : 'left' }` : `hold ${ right ? 'D' : 'A' }` }` );

			}
			if ( before < 4 && this.rideTime >= 4 ) {

				const [ up, low ] = this.touch ? [ 'Stick up', 'Stick down' ] : [ 'W', 'S' ];
				this.say( `${ this.facing > 0 ? low : up }: drop for speed · ${ this.facing > 0 ? up : low }: climb the face · other way: cut back`, 3 );

			}
			this.rideStep( dt, line, crests, depth, side, down );
			const faded = this.lost > 4 && depth > 6; // a broken wave has no peak to find: keep riding it
			if ( depth < 0.6 || faded || inp.hit( 'KeyQ' ) ) {

				this.best = Math.max( this.best, this.rideTime );
				this.say( `Rode ${ this.rideTime.toFixed( 1 ) } s${ faded ? ', the wave faded' : '' } · ${ this.touch ? 'tap Reset' : 'press R' } to go back to the lineup`, 5 );
				this.state = 'paddle';
				if ( this.fpv ) this.yaw = this.pitch = 0;
				this.vx = this.vz = this.along = 0;

			} else if ( this.knocked( dt, depth ) ) {

				this.best = Math.max( this.best, this.rideTime );
				this.fall( `Rode ${ this.rideTime.toFixed( 1 ) } s, then the whitewater got you · head for the open side` );

			}

		}

		const edge = this.terrain.size / 2 - 20;
		p.x = Math.max( - edge, Math.min( edge, p.x ) );
		p.z = Math.max( - edge, Math.min( edge, p.z ) );
		if ( this.state === 'ride' && line.length > 1 ) {

			this.rideHeight( dt, line );

		} else if ( this.state !== 'duck' ) this.floatOn( dt, surfaceY );

		// next read-back: the travel line, the rider and the lens
		this.requestLine();
		q.setPoint( this.slot + SAMPLES, p.x, p.z, true );
		q.setPoint( this.slot + SAMPLES + 1, this.camera.position.x, this.camera.position.z );
		q.setPoint( 0, this.camera.position.x, this.camera.position.z );

		this.placeRider( dt, line );
		this.placeCamera( dt );
		this.showChurn();
		this.lineup.update( dt );
		if ( this.touch ) {

			this.pad.show( this.state, this.rolling ? 'duck' : this.ready && ! this.lineup.priority ? 'up' : '' );
			this.picture.update( dt );

		}
		this.throwSpray( dt );

		this.messageT -= dt;
		this.hud.textContent = this.messageT > 0 ? this.message
			: this.state === 'wipe' ? 'Held under…'
			: this.state === 'duck' ? 'Under water…'
			: this.state === 'pop' ? 'Standing · no wave to push you'
			: this.state === 'ride' ? `Riding ${ this.rideTime.toFixed( 1 ) } s${ this.rise > 2 ? ` · ${ Math.round( this.speed * 3.6 ) } km/h` : '' }`
				: this.rolling ? ( this.touch ? 'Whitewater coming, tap Dive!' : 'Whitewater coming, press C to dive!' )
				: depth >= MAX_DEPTH ? 'Deep water · waves have not formed yet'
				: this.ready && this.lineup.priority ? `${ this.lineup.priority.name } has priority · wait to give way, go and you drop in`
				: this.ready ? ( this.touch ? 'Tap Pop up now!' : 'Left click or Space now!' ) : `Waiting for a wave${ this.best ? ` · best ride ${ this.best.toFixed( 1 ) } s` : '' }`;

	}

	// onto the wave behind, toward the side the board is already angled to
	catchWave( crest, side, text ) {

		this.takeOff( crest.s, Math.sign( side ) || peelSide( this.spot, this.pos.x ) );
		if ( this.fpv ) this.yaw = this.pitch = 0;
		this.say( text, PADDLE_IN );
		this.lineup.playerTookOff();

	}

	fall( text ) {

		this.wipeOut();
		this.say( text, 4 );

	}

	// Inside a broken wave the eyes see only churning foam. Two sheets of bubbles, drawn once and
	// turned against each other, cover the first-person view while the wave rolls over the rider.
	buildChurn() {

		const n = 512, tile = document.createElement( 'canvas' );
		tile.width = tile.height = n;
		const g = tile.getContext( '2d' );
		for ( let i = 0; i < 520; i ++ ) {

			const big = i < 90, r = big ? 40 + Math.random() * 60 : 3 + Math.random() ** 3 * 26;
			const x = Math.random() * n, y = Math.random() * n, a = big ? 0.32 : 0.2 + Math.random() * 0.3;
			const tint = big && i % 3 === 0 ? '70,150,150' : '240,250,248';
			for ( const ox of [ - n, 0, n ] ) for ( const oy of [ - n, 0, n ] ) { // wraps round the edges

				const cx = x + ox, cy = y + oy;
				if ( cx + r < 0 || cy + r < 0 || cx - r > n || cy - r > n ) continue;
				const grad = g.createRadialGradient( cx, cy, 0, cx, cy, r );
				grad.addColorStop( 0, `rgba(${ tint },${ a })` );
				grad.addColorStop( 1, `rgba(${ tint },0)` );
				g.fillStyle = grad;
				g.fillRect( cx - r, cy - r, r * 2, r * 2 );

			}

		}

		const view = this.foamView = document.createElement( 'canvas' ); // soft foam: a small canvas stretched over the screen
		view.width = 640;
		view.height = 360;
		view.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;z-index:24;pointer-events:none;display:none';
		this.foamPen = view.getContext( '2d' );
		this.foamTile = this.foamPen.createPattern( tile, 'repeat' );
		document.body.appendChild( view );

	}

	showChurn() {

		const t = this.wipeTime, on = this.fpv && this.state === 'wipe' && t < 1.7;
		this.foamView.style.display = on ? 'block' : 'none';
		if ( ! on ) return;
		const k = Math.max( 0, Math.min( 1, ( 1.7 - t ) / 0.7 ) ), s = this.wipeSide || 1, g = this.foamPen;
		this.foamView.style.opacity = k * k * ( 3 - 2 * k );
		g.setTransform( 1, 0, 0, 1, 0, 0 );
		g.fillStyle = 'rgb(150,196,194)';
		g.fillRect( 0, 0, 640, 360 );
		g.fillStyle = this.foamTile;
		for ( const [ size, turn, drift ] of [ [ 0.95, 1, 60 ], [ 0.5, - 1.6, 130 ] ] ) {

			g.setTransform( 1, 0, 0, 1, 320, 180 );
			g.rotate( s * turn * t );
			g.scale( size * ( 1 + t * 0.25 ), size * ( 1 + t * 0.25 ) );
			g.translate( s * turn * t * 50, t * drift );
			g.fillRect( - 1600, - 1600, 3200, 3200 );

		}

	}

	// eyes of the rider: ahead of the head, so the board and the arms stay in view below
	placeEyes( dt ) {

		const p = this.pos, ride = this.state === 'ride';
		const az = ride ? this.yaw + this.heading : this.a0 + this.yaw;
		const k = this.rise / 3;
		// eyes drop to the hands while pushing up, then lift to the horizon
		const push = this.rise < 2.4 ? Math.sin( Math.PI * this.rise / 2.4 ) : 0;
		// the lens rides on the posed head in every state, so the shoulders and back stay behind it
		const eye = new Vector3( 0, 0.6 + 0.86 * k, 0.6 - 0.48 * k );
		if ( this.shown && this.state !== 'wipe' ) {

			const h = this.joint( 'Head', this.shown.turn ).add( this.shown.at );
			eye.set( h.x, h.y, h.z + 0.06 * ( 1 - k ) );

		}
		this.eye ??= eye.clone();
		this.eye.lerp( eye, 1 - Math.exp( - dt * 16 ) );
		const at = this.eye.clone().applyQuaternion( this.root.quaternion ); // the board tilts on the face, and the head with it
		const lean = 0.3 * k; // upright, the face is in front of the neck whichever way it looks
		this.anchorY += ( p.y - this.anchorY ) * ( 1 - Math.pow( 0.0001, dt ) );
		const cam = this.camera.position;
		cam.set( p.x + at.x + Math.sin( az ) * lean, this.anchorY + at.y + 0.22 - 0.06 * k - this.down * ( this.state === 'duck' ? 1 : 1.3 ), p.z + at.z + Math.cos( az ) * lean );
		const el = Math.max( - 1.05, - ( 0.38 - 0.08 * k ) - 0.62 * push - this.pitch );
		this.camera.lookAt( new Vector3( cam.x + Math.sin( az ) * Math.cos( el ), cam.y + Math.sin( el ), cam.z + Math.cos( az ) * Math.cos( el ) ) );
		if ( ride ) this.camera.rotateZ( this.turn * 0.09 ); // the head leans into a carve
		if ( this.state === 'wipe' ) this.camera.rotateZ( this.wipeSide * 0.9 * Math.sin( this.wipeTime * 3.4 ) * Math.exp( - this.wipeTime * 0.9 ) );

	}

	placeCamera( dt ) {

		if ( this.fov === undefined ) this.fov = this.wideFov = this.camera.fov;
		// an upright phone sees a narrow strip of the sea: open the lens
		this.baseFov = this.wideFov + 14 * Math.max( 0, Math.min( 1, ( 1.1 - this.camera.aspect ) / 0.5 ) );
		// the lens opens a little more the faster they go
		const rush = this.state === 'ride' ? Math.max( 0, Math.min( 5, ( this.speed - 7.5 ) * 2 ) ) : 0;
		const target = this.rise > 1 ? this.baseFov + ( this.camera.aspect < 1 ? 4 : 10 ) + rush : this.baseFov;
		if ( Math.abs( target - this.fov ) > 0.05 ) {

			this.fov += ( target - this.fov ) * Math.min( 1, dt * 2 );
			this.camera.fov = this.fov;
			this.camera.updateProjectionMatrix();

		}

		if ( this.fpv ) return this.placeEyes( dt );

		const p = this.pos, ride = this.state === 'ride', q = this.query;
		// swings round with the board, not at once when it changes direction
		const way = ! ride ? 0 : this.rise > 2 ? Math.max( - 1, Math.min( 1, this.theta * 1.6 ) ) : this.dir;
		const off = ride ? new Vector3( - way * 2.4, 2.3, - 5.8 ) : new Vector3( 0.6, 2.2, - 6.2 );
		const look = ride ? new Vector3( way * 1.1, 0.8, 0 ) : new Vector3( 0, 0.5, 3.5 );
		const e = 1 - Math.pow( 0.02, dt );
		this.camOff.lerp( off, e );
		this.lookOff.lerp( look, e );
		this.anchorY += ( p.y - this.anchorY ) * ( 1 - Math.pow( 0.002, dt ) );
		// orbit the follow offset round the rider by the mouse angles
		const pivot = 0.7, o = this.camOff;
		const flat = Math.hypot( o.x, o.z ), dist = Math.hypot( flat, o.y - pivot ) * this.zoom;
		const el = Math.max( - 0.05, Math.min( 1.3, Math.atan2( o.y - pivot, flat ) + this.pitch ) );
		const az = Math.atan2( o.x, o.z ) + this.a0 + this.yaw;
		const cam = this.camera.position;
		cam.set( p.x + Math.sin( az ) * Math.cos( el ) * dist, this.anchorY + pivot + Math.sin( el ) * dist, p.z + Math.cos( az ) * Math.cos( el ) * dist );
		const w = q.cpuValid ? q.cpu[ ( this.slot + SAMPLES + 1 ) * 4 ] : 0;
		if ( Number.isFinite( w ) && cam.y < w + 0.9 ) cam.y = w + 0.9;
		cam.y = Math.max( cam.y, this.terrain.heightAt( cam.x, cam.z ) + 0.7 );
		const l = this.lookOff, s = Math.sin( this.a0 + this.yaw ), c = Math.cos( this.a0 + this.yaw );
		this.camera.lookAt( new Vector3( p.x + l.x * c + l.z * s, this.anchorY + l.y, p.z - l.x * s + l.z * c ) );
		if ( this.state === 'wipe' ) this.camera.rotateZ( 0.05 * Math.sin( this.wipeTime * 21 ) * Math.exp( - this.wipeTime * 2.5 ) );

	}

}
