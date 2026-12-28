// PeakRead surfing on top of Tidewater's shore waves (MIT, see LICENSE): paddle, catch, ride.
import { Group, Mesh, Vector3, Quaternion, Matrix4, BufferGeometry, Float32BufferAttribute } from '../engine/index.js';
import { SkinnedModel } from '../engine/render/Skinning.js';
import { loadGLB } from '../engine/loaders/GLTF.js';
import { prepare, mergePrepared, sphere, box, mat4 } from '../world/boat/GeoKit.js';
import { createPropMaterial } from '../game/GameMaterials.js';
import { SPRAY } from '../fx/Spray.js';

const SPOT_X = - 20;
const SAMPLES = 40; // water heights read along the wave's travel line
const FROM = - 6, STEP = 0.75; // metres relative to the rider, + is out to sea
const MAX_DEPTH = 14; // the shore waves fade into open-ocean chop beyond this depth

const v = ( x, y, z ) => new Vector3( x, y, z ).normalize();

export class SurfMode {

	constructor( app ) {

		this.app = app;
		this.input = app.input;
		this.terrain = app.terrainData;
		this.query = app.query;
		this.camera = app.camera;
		app.shore.amplitude.value = Number( app.qs.get( 'wave' ) ) || 0.8;
		app.settings.timeOfDay = Number( app.qs.get( 'time' ) ) || 17.35; // low warm sun: long glints and lit spray
		app.shore.period.value = 12;
		// the thrown lip reads as a solid slab from the rider's side: thin it out
		if ( app.breakers.params.sheet ) app.breakers.params.sheet.value = 0.3;

		let z = - 45;
		while ( z < 80 && this.terrain.heightAt( SPOT_X, z ) > - 3.6 ) z += 0.5;
		this.lineupZ = z;
		this.pos = new Vector3( SPOT_X, 0, z );
		this.state = 'paddle';
		this.vx = 0; // velocity on the water
		this.vz = 0;
		this.along = 0; // speed along the crest while riding
		this.dir = 1; // ride direction along the crest
		this.gap = 0; // how far the ridden crest is behind the rider
		this.sea = { x: 0, z: 1 }; // unit vector the waves come from, at the rider
		this.a0 = 0; // its azimuth: the camera and the controls are relative to it
		this.sprint = 0;
		this.turn = 0; // board bank, -1..1
		this.steer = 0;
		this.clock = 0;
		this.sprayOwed = 0;
		this.face = 1.6; // metres ahead of the crest
		this.rideTime = 0;
		this.best = 0;
		this.phase = 0;
		this.slot = this.query.allocate( 'surf', SAMPLES + 2 );
		this.camOff = new Vector3( 0.5, 2.2, - 6.4 );
		this.lookOff = new Vector3( 0, 0.5, 3.5 );
		this.anchorY = 0;
		this.yaw = 0; // camera orbit set with the mouse
		this.pitch = 0;
		this.zoom = 1;
		this.lookIdle = 0;
		this.heading = Math.PI;
		this.fpv = false; // first person view, toggled with V
		this.message = '点击锁定鼠标 · WASD 划水 · 浪到身后点左键起乘 · V 切视角';
		this.messageT = 8;

		this.root = new Group();
		this.root.name = 'surfer';
		app.scene.add( this.root );
		this.board = new Mesh( buildBoard(), createPropMaterial( 'surfboard' ) );
		this.board.castShadow = true;
		this.root.add( this.board );
		this.body = new Group();
		this.root.add( this.body );
		this.model = null;
		this.loadRider().catch( ( e ) => console.error( 'surfer load failed', e ) );

		this.hud = document.createElement( 'div' );
		this.hud.id = 'surf-hud';
		this.hud.style.cssText = 'position:fixed;left:50%;bottom:28px;transform:translateX(-50%);z-index:30;padding:8px 16px;border-radius:20px;background:rgba(5,15,25,.55);color:#fff;font:14px system-ui;pointer-events:none;white-space:nowrap';
		document.body.appendChild( this.hud );
		const css = document.createElement( 'style' );
		css.textContent = 'body.surf #fps, body.surf .tw-root > *:not(.tw-start) { display:none !important } body:has(.tw-root.is-starting) :is(#surf-hud, #surf-touch), body:has(#loader:not(.tw-hidden)) :is(#surf-hud, #surf-touch) { display:none }';
		document.head.appendChild( css );
		document.body.classList.add( 'surf' );
		if ( matchMedia( '(pointer: coarse)' ).matches ) this.buildTouchControls();
		this.bindPointer();
		// the start card belongs to the island game: retitle it for surfing
		const card = document.querySelector( '.tw-start' );
		if ( card ) {

			card.querySelector( '.tw-start-title' ).textContent = 'PEAKREAD OCEAN';
			card.querySelector( '.tw-start-cta span:last-child' ).textContent = '点击开始冲浪';
			card.querySelector( '.tw-start-keys' ).innerHTML = this.touch ? '<span>用屏幕下方的按钮划水和起乘</span>' : '<span><kbd>鼠标</kbd>转视角 / 滚轮远近</span><span><kbd>左键</kbd>起乘</span><span><kbd>右键</kbd>快划</span><span><kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd>划水 / 控板</span><span><kbd>Shift</kbd>快划</span><span><kbd>空格</kbd>起乘</span><span><kbd>V</kbd>第一视角</span><span><kbd>R</kbd>回浪点</span><span><kbd>Q</kbd>下板</span>';

		}
		window.__surf = this;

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

	// on-screen buttons that press the same keys the keyboard does
	buildTouchControls() {

		const keys = this.input.keys, pressed = this.input.pressed;
		const pad = document.createElement( 'div' );
		pad.id = 'surf-touch';
		const button = ( label, code, x, y, w = 64 ) => {

			const b = document.createElement( 'button' );
			b.textContent = label;
			b.dataset.key = code;
			b.style.cssText = `position:fixed;${ x };bottom:calc(${ y }px + env(safe-area-inset-bottom));width:${ w }px;height:64px;z-index:31;border:1px solid rgba(255,255,255,.35);border-radius:18px;background:rgba(5,15,25,.45);color:#fff;font:600 17px system-ui;touch-action:none;user-select:none;-webkit-user-select:none;-webkit-touch-callout:none`;
			const up = () => keys.delete( code );
			b.addEventListener( 'pointerdown', ( e ) => {

				e.preventDefault();
				keys.add( code );
				pressed.add( code );
				// a finger sliding off should not drop the key; not every browser allows capture here
				try {

					b.setPointerCapture( e.pointerId );

				} catch {}

			} );
			for ( const t of [ 'pointerup', 'pointercancel', 'lostpointercapture' ] ) b.addEventListener( t, up );
			b.addEventListener( 'contextmenu', ( e ) => e.preventDefault() );
			pad.appendChild( b );

		};
		button( '◀', 'KeyA', 'left:12px', 24 );
		button( '▶', 'KeyD', 'left:148px', 24 );
		button( '▲', 'KeyW', 'left:80px', 92 );
		button( '▼', 'KeyS', 'left:80px', 24 );
		button( '起乘', 'Space', 'right:12px', 24, 96 );
		button( '快划', 'ShiftLeft', 'right:12px', 96, 96 );
		button( '下板', 'KeyQ', 'right:12px', 168, 96 );
		button( '视角', 'KeyV', 'right:12px', 240, 96 );
		button( '回浪点', 'KeyR', 'left:12px', 168, 96 );
		document.body.appendChild( pad );
		this.touch = true;
		this.hud.style.bottom = 'calc(322px + env(safe-area-inset-bottom))';
		this.message = '按钮划水 · 浪到身后点「起乘」';

	}

	async loadRider() {

		const model = await SkinnedModel.create( await loadGLB( 'models/characters/surfer.glb' ) );
		for ( const m of model.materials ) {

			m.underwaterLighting = 'lite';
			m.roughness = Math.min( m.roughness, 0.55 ); // everything on a surfer is wet

		}
		const names = model.gltf.nodes.map( ( n ) => n.name );
		this.node = ( n ) => names.indexOf( 'Bip01 ' + n );
		this.body.add( model.group );
		this.model = model;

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
		this.pose( [
			[ 'Spine', 'Spine1', v( 0, 1, - 0.12 ) ],
			[ 'Neck', 'Head', v( 0, 0.7, - 0.75 ) ],
			[ 'L UpperArm', 'L Forearm', arm( 1, p ) ], [ 'L Forearm', 'L Hand', arm( 1, p + 0.5 ) ],
			[ 'R UpperArm', 'R Forearm', arm( - 1, p + Math.PI ) ], [ 'R Forearm', 'R Hand', arm( - 1, p + Math.PI + 0.5 ) ],
			[ 'L Thigh', 'L Calf', v( 0.08, - 1, 0 ) ], [ 'L Calf', 'L Foot', v( 0.02, - 1, - 0.08 ) ],
			[ 'R Thigh', 'R Calf', v( - 0.08, - 1, 0 ) ], [ 'R Calf', 'R Foot', v( - 0.02, - 1, - 0.08 ) ],
		] );

	}

	// turn: -1..1 carving, low: 0..1 compression, sway: slow balance motion
	poseStand( lean, turn, low, sway ) {

		const w = sway * 0.12, k = low * 0.25;
		this.pose( [
			[ 'Spine', 'Spine1', v( lean + turn * 0.25, 0.8 - k, 0.5 + k + Math.abs( turn ) * 0.15 ) ],
			[ 'Neck', 'Head', v( - turn * 0.2, 0.85, 0.5 ) ],
			[ 'L Thigh', 'L Calf', v( 0.55, - 0.5 + k, 0.65 + k ) ], [ 'L Calf', 'L Foot', v( 0.1, - 0.75, - 0.62 - k ) ],
			[ 'R Thigh', 'R Calf', v( - 0.55, - 0.55 + k, 0.6 + k ) ], [ 'R Calf', 'R Foot', v( - 0.1, - 0.75, - 0.55 - k ) ],
			[ 'L UpperArm', 'L Forearm', v( 0.85, - 0.4 + turn * 0.35 + w, 0.3 ) ], [ 'L Forearm', 'L Hand', v( 0.65, - 0.1 + turn * 0.3 + w, 0.7 ) ],
			[ 'R UpperArm', 'R Forearm', v( - 0.75, - 0.5 - turn * 0.35 - w, 0.15 ) ], [ 'R Forearm', 'R Hand', v( - 0.45, - 0.2 - turn * 0.25 - w, 0.85 ) ],
		] );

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
		if ( ! spray ) return;
		const p = this.pos, h = this.heading, fx = Math.sin( h ), fz = Math.cos( h );
		const ride = this.state === 'ride';
		const speed = ride ? Math.hypot( this.along, this.vx, this.vz ) : Math.hypot( this.vx, this.vz );
		if ( speed < 0.8 ) return;
		this.sprayOwed += dt * ( ride ? 700 : 90 ) * Math.min( 2, speed / 5 );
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
		for ( let i = 0; i < SAMPLES; i ++ ) {

			const k = ( this.slot + i ) * 4;
			const h = q.cpu[ k ];
			const x = q.resultInputs[ k ], z = q.resultInputs[ k + 1 ];
			// s: distance from the rider toward the open sea
			if ( Number.isFinite( h ) && z !== 0 ) line.push( { s: ( x - this.pos.x ) * this.sea.x + ( z - this.pos.z ) * this.sea.z, h } );

		}

		return line.sort( ( a, b ) => a.s - b.s );

	}

	crests( line ) {

		const out = [];
		for ( let i = 2; i < line.length - 2; i ++ ) {

			const h = line[ i ].h;
			if ( h < 0.22 || h < line[ i - 1 ].h || h < line[ i + 1 ].h || h < line[ i - 2 ].h || h < line[ i + 2 ].h ) continue;
			const low = Math.min( ...line.slice( Math.max( 0, i - 12 ), i ).map( ( p ) => p.h ) );
			if ( h - low > 0.25 ) out.push( line[ i ] );

		}

		return out;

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
		if ( inp.hit( 'KeyV' ) ) {

			this.fpv = ! this.fpv;
			this.yaw = this.state === 'ride' ? 0 : this.yaw;
			this.pitch = 0;
			this.say( this.fpv ? '第一视角' : '第三视角', 2 );

		}
		if ( inp.hit( 'KeyR' ) ) {

			this.state = 'paddle';
			p.set( SPOT_X, p.y, this.lineupZ );
			this.vx = this.vz = this.along = this.yaw = this.pitch = 0;
			this.say( '回到浪点', 2 );

		}
		const strafe = axis( 'KeyA', 'KeyD' ), fwd = axis( 'KeyS', 'KeyW' );
		// along the wave, screen right: the sign flips when the camera is turned round to the beach
		const viewAz = this.yaw + ( this.fpv && this.state === 'ride' ? this.heading - this.a0 : 0 );
		const side = - strafe * ( Math.cos( viewAz ) >= 0 ? 1 : - 1 );

		this.ready = !! behind && behind.s < 3.6 && depth > 0.9 && depth < MAX_DEPTH && this.state === 'paddle';
		if ( this.state === 'paddle' ) {

			// paddle relative to the camera: W goes where it looks. Holding fast paddle in open
			// water builds up, so a distant break is reachable
			const fast = inp.down( 'ShiftLeft' ) || inp.rightDown;
			this.sprint = fast && depth > 3 && ( strafe || fwd ) ? this.sprint + dt : 0;
			const speed = fast ? 3.6 + Math.min( 5.4, Math.max( 0, this.sprint - 1 ) * 2.5 ) : 2.2;
			const az = this.a0 + this.yaw, s = Math.sin( az ), c = Math.cos( az ), n = Math.hypot( strafe, fwd ) || 1;
			this.vx += ( ( s * fwd - c * strafe ) / n * speed - this.vx ) * Math.min( 1, dt * 4 );
			this.vz += ( ( c * fwd + s * strafe ) / n * speed - this.vz ) * Math.min( 1, dt * 4 );
			// free water everywhere: only the sand itself stops the board (sliding along it)
			const dry = ( x, z ) => { const h = this.terrain.heightAt( x, z ); return h > - 0.3 && h > this.terrain.heightAt( p.x, p.z ); };
			if ( ! dry( p.x + this.vx * dt, p.z ) ) p.x += this.vx * dt;
			if ( ! dry( p.x, p.z + this.vz * dt ) ) p.z += this.vz * dt;
			this.phase += dt * ( 2 + Math.min( 4, Math.hypot( this.vx, this.vz ) ) * 1.8 );
			if ( inp.hit( 'Space' ) ) {

				if ( this.ready ) {

					this.state = 'ride';
					this.gap = behind.s;
					this.face = Math.max( 1.5, Math.min( 2.4, behind.s ) );
					// toward the side the board is already angled to
					this.dir = side || ( this.vx * sz - this.vz * sx < - 0.5 ? - 1 : 1 );
					this.along = this.vx * sz - this.vz * sx;
					this.rideTime = 0;
					this.lost = 0;
					if ( this.fpv ) this.yaw = this.pitch = 0;
					this.say( this.touch ? '起乘!◀▶ 沿浪面走 · ▲▼ 上下浪壁' : '起乘!A/D 沿浪面走 · W/S 上下浪壁' );

				} else if ( depth <= 0.9 ) this.say( '水太浅,往外划一点再起乘' );
				else if ( depth >= MAX_DEPTH ) this.say( '这里水太深,浪还没成形:往岸边或礁盘划' );
				else this.say( this.touch ? '浪还没到:等提示出现再点「起乘」' : '浪还没到:等浪峰贴到身后再起乘' );

			}

		} else {

			this.rideTime += dt;
			// follow the crest at the shallow-water wave speed, correct from the heights
			const c = Math.sqrt( 9.81 * Math.max( 0.5, depth ) );
			const near = crests.filter( ( k ) => Math.abs( k.s - this.gap ) < 2.5 )
				.sort( ( a, b ) => Math.abs( a.s - this.gap ) - Math.abs( b.s - this.gap ) )[ 0 ];
			if ( near ) this.gap += ( near.s - this.gap ) * Math.min( 1, dt * 7 );
			this.lost = near || ! line.length ? 0 : this.lost + dt;
			if ( side ) this.dir = side;
			this.steer = fwd;
			this.face = Math.max( 1.35, Math.min( 3.2, this.face + fwd * dt * 1.6 ) );
			this.along += ( this.dir * ( side ? 5 : 3.2 ) - this.along ) * Math.min( 1, dt * 3 );
			// shoreward with the wave (closing on the wanted spot on its face) and along the crest
			const fix = ( this.gap - this.face ) * Math.min( 1, dt * 8 );
			this.gap -= fix;
			this.vx = - sx * c;
			this.vz = - sz * c;
			p.x += this.vx * dt + sx * fix + sz * this.along * dt;
			p.z += this.vz * dt + sz * fix - sx * this.along * dt;
			const faded = this.lost > 4 && depth > 6; // a broken wave has no peak to find: keep riding it
			if ( depth < 0.6 || faded || inp.hit( 'KeyQ' ) ) {

				this.best = Math.max( this.best, this.rideTime );
				this.say( `滑了 ${ this.rideTime.toFixed( 1 ) } 秒${ faded ? ',浪散了' : '' } · ${ this.touch ? '点「回浪点」' : '按 R' }回到浪点`, 5 );
				this.state = 'paddle';
				if ( this.fpv ) this.yaw = this.pitch = 0;
				this.vx = this.vz = this.along = 0;

			}

		}

		const edge = this.terrain.size / 2 - 20;
		p.x = Math.max( - edge, Math.min( edge, p.x ) );
		p.z = Math.max( - edge, Math.min( edge, p.z ) );
		if ( this.state === 'ride' && line.length > 1 ) {

			// The read-back is a few frames old and the face is steep: read the profile where this
			// point of the wave was then (seaward by speed x latency), under the whole board.
			const lag = Math.hypot( this.vx, this.vz ) * 0.07;
			const at = ( z ) => {

				let i = 1;
				while ( i < line.length - 1 && line[ i ].s < z ) i ++;
				const a = line[ i - 1 ], b = line[ i ];
				const t = Math.max( 0, Math.min( 1, ( z - a.s ) / ( b.s - a.s || 1 ) ) );
				return a.h + ( b.h - a.h ) * t;

			};
			const z = lag;
			const deck = Math.max( at( z ), ( at( z - 0.7 ) + at( z + 0.7 ) ) / 2 ) + 0.06;
			p.y += ( deck - p.y ) * Math.min( 1, dt * ( deck > p.y ? 45 : 14 ) );

		} else p.y += ( surfaceY - p.y ) * Math.min( 1, dt * 18 );

		// next read-back: the travel line, the rider and the lens
		for ( let i = 0; i < SAMPLES; i ++ ) q.setPoint( this.slot + i, p.x + sx * ( FROM + i * STEP ), p.z + sz * ( FROM + i * STEP ) );
		q.setPoint( this.slot + SAMPLES, p.x, p.z );
		q.setPoint( this.slot + SAMPLES + 1, this.camera.position.x, this.camera.position.z );
		q.setPoint( 0, this.camera.position.x, this.camera.position.z );

		this.placeRider( dt, line );
		this.placeCamera( dt );
		this.throwSpray( dt );

		this.messageT -= dt;
		this.hud.textContent = this.messageT > 0 ? this.message
			: this.state === 'ride' ? `滑行 ${ this.rideTime.toFixed( 1 ) } 秒`
				: depth >= MAX_DEPTH ? '深水区 · 浪还没成形'
				: this.ready ? ( this.touch ? '现在点「起乘」!' : '现在点左键或按空格!' ) : `等浪${ this.best ? ` · 最长 ${ this.best.toFixed( 1 ) } 秒` : '' }`;

	}

	placeRider( dt, line ) {

		const p = this.pos, ride = this.state === 'ride';
		const at = ( z ) => {

			let best = null;
			for ( const s of line ) if ( ! best || Math.abs( s.s - z ) < Math.abs( best.s - z ) ) best = s;
			return best ? best.h : p.y;

		};
		const slope = Math.max( - 0.5, Math.min( 0.5, ( at( 0.8 ) - at( - 0.8 ) ) / 1.6 ) );
		// turn the board smoothly; idle surfers swing back to face the beach
		const target = ride ? this.a0 + Math.atan2( this.along, - 3.5 ) : this.fpv ? this.a0 + this.yaw : Math.hypot( this.vx, this.vz ) > 0.3 ? Math.atan2( this.vx, this.vz ) : this.a0 + Math.PI;
		const turn = Math.atan2( Math.sin( target - this.heading ), Math.cos( target - this.heading ) );
		this.heading += turn * Math.min( 1, dt * ( ride ? 12 : this.fpv ? 20 : 5 ) );
		const heading = this.heading;
		this.root.position.set( p.x, p.y + ( ride ? - 0.01 : 0.07 ), p.z );
		// bank the board into a carve: how hard the line or the height on the face is changing
		const carve = ride ? Math.max( - 1, Math.min( 1, ( turn * 1.6 ) + this.steer * 0.55 * this.dir ) ) : 0;
		this.turn += ( carve - this.turn ) * Math.min( 1, dt * 5 );
		this.root.rotation.set( Math.cos( heading - this.a0 ) > 0 ? - Math.atan( slope ) : Math.atan( slope ), heading, - this.turn * 0.32, 'YXZ' );
		if ( ! this.model ) return;
		if ( ride ) {

			this.body.rotation.set( 0, ( this.dir > 0 ? 1 : - 1 ) * Math.PI / 2, 0 );
			this.clock += dt;
			this.poseStand( 0.08 * this.dir, this.turn * this.dir, Math.min( 1, Math.abs( this.turn ) + Math.max( 0, 2 - this.face ) * 0.5 ), Math.sin( this.clock * 2.3 ) + 0.4 * Math.sin( this.clock * 5.1 ) );

		} else {

			this.body.rotation.set( Math.PI / 2, 0, 0 );
			this.poseProne();

		}

		this.model.update( dt );
		// first person: the lens sits where the head is, so don't draw it
		for ( const m of this.model.meshes ) if ( m.name === 'skinned:head' ) m.visible = ! this.fpv;
		if ( ride ) {

			// soles on the deck
			const W = this.model.world;
			const foot = Math.min( W[ this.node( 'L Foot' ) * 16 + 13 ], W[ this.node( 'R Foot' ) * 16 + 13 ] );
			this.body.position.set( 0, 0.14 - foot, 0 );

		} else this.body.position.set( 0, 0.2, - 0.95 );

	}

	// eyes of the rider: ahead of the head, so the board and the arms stay in view below
	placeEyes( dt ) {

		const p = this.pos, ride = this.state === 'ride';
		const az = ride ? this.yaw + this.heading : this.a0 + this.yaw;
		const fwd = ride ? 0.12 : 0.3, up = ride ? 1.62 : 0.82;
		this.anchorY += ( p.y - this.anchorY ) * ( 1 - Math.pow( 0.0001, dt ) );
		const cam = this.camera.position;
		cam.set( p.x + Math.sin( this.heading ) * fwd, this.anchorY + up, p.z + Math.cos( this.heading ) * fwd );
		const el = - ( ride ? 0.3 : 0.38 ) - this.pitch;
		this.camera.lookAt( new Vector3( cam.x + Math.sin( az ) * Math.cos( el ), cam.y + Math.sin( el ), cam.z + Math.cos( az ) * Math.cos( el ) ) );

	}

	placeCamera( dt ) {

		if ( this.fov === undefined ) this.fov = this.baseFov = this.camera.fov;
		const target = this.state === 'ride' ? this.baseFov + 10 : this.baseFov;
		if ( Math.abs( target - this.fov ) > 0.05 ) {

			this.fov += ( target - this.fov ) * Math.min( 1, dt * 2 );
			this.camera.fov = this.fov;
			this.camera.updateProjectionMatrix();

		}

		if ( this.fpv ) return this.placeEyes( dt );

		const p = this.pos, ride = this.state === 'ride', q = this.query;
		const off = ride ? new Vector3( - this.dir * 2.4, 2.3, - 5.8 ) : new Vector3( 0.6, 2.2, - 6.2 );
		const look = ride ? new Vector3( this.dir * 0.8, 0.8, 0 ) : new Vector3( 0, 0.5, 3.5 );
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

	}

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

function buildBoard() {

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

		} ), { color: 0xe9e6da, rough: 0.12 } ),
		onDeck( - 0.014, 0.014, 0.02, 0.97, 0.0015, { color: 0x6b4a2a, rough: 0.2 } ), // stringer
		onDeck( 0.72, 0.84, 0.06, 0.88, 0.0012, { color: 0x0f6f7a, rough: 0.15 } ),
		onDeck( - 0.84, - 0.72, 0.06, 0.88, 0.0012, { color: 0x0f6f7a, rough: 0.15 } ),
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
