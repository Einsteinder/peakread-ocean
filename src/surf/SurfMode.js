// PeakRead surfing on top of Tidewater's shore waves (MIT, see LICENSE): paddle, catch, ride.
import { Group, Mesh, Vector3, Quaternion, Matrix4 } from '../engine/index.js';
import { SkinnedModel } from '../engine/render/Skinning.js';
import { loadGLB } from '../engine/loaders/GLTF.js';
import { prepare, mergePrepared, sphere, box, mat4 } from '../world/boat/GeoKit.js';
import { createPropMaterial } from '../game/GameMaterials.js';

const SPOT_X = - 20;
const SAMPLES = 24; // water heights read along the wave's travel line
const FROM = - 4, STEP = 0.75; // metres relative to the rider, + is out to sea

const v = ( x, y, z ) => new Vector3( x, y, z ).normalize();

export class SurfMode {

	constructor( app ) {

		this.app = app;
		this.input = app.input;
		this.terrain = app.terrainData;
		this.query = app.query;
		this.camera = app.camera;
		app.shore.amplitude.value = Number( app.qs.get( 'wave' ) ) || 0.55;
		app.shore.period.value = 12;
		// the thrown lip reads as a solid slab from the rider's side: thin it out
		if ( app.breakers.params.sheet ) app.breakers.params.sheet.value = 0.45;

		let z = - 45;
		while ( z < 80 && this.terrain.heightAt( SPOT_X, z ) > - 2.8 ) z += 0.5;
		this.lineupZ = z;
		this.pos = new Vector3( SPOT_X, 0, z );
		this.state = 'paddle';
		this.vx = 0;
		this.vz = 0;
		this.dir = 1; // ride direction along x
		this.crestZ = null;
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
			card.querySelector( '.tw-start-keys' ).innerHTML = this.touch ? '<span>用屏幕下方的按钮划水和起乘</span>' : '<span><kbd>鼠标</kbd>转视角 / 滚轮远近</span><span><kbd>左键</kbd>起乘</span><span><kbd>右键</kbd>快划</span><span><kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd>划水 / 控板</span><span><kbd>Shift</kbd>快划</span><span><kbd>空格</kbd>起乘</span><span><kbd>V</kbd>第一视角</span><span><kbd>Q</kbd>下板</span>';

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
		document.body.appendChild( pad );
		this.touch = true;
		this.hud.style.bottom = 'calc(322px + env(safe-area-inset-bottom))';
		this.message = '按钮划水 · 浪到身后点「起乘」';

	}

	async loadRider() {

		const model = await SkinnedModel.create( await loadGLB( 'models/characters/surfer.glb' ) );
		for ( const m of model.materials ) m.underwaterLighting = 'lite';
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

	poseStand( lean ) {

		this.pose( [
			[ 'Spine', 'Spine1', v( lean, 0.8, 0.55 ) ],
			[ 'Neck', 'Head', v( 0, 1, - 0.1 ) ],
			[ 'L Thigh', 'L Calf', v( 0.55, - 0.5, 0.65 ) ], [ 'L Calf', 'L Foot', v( 0.1, - 0.75, - 0.62 ) ],
			[ 'R Thigh', 'R Calf', v( - 0.55, - 0.5, 0.65 ) ], [ 'R Calf', 'R Foot', v( - 0.1, - 0.75, - 0.62 ) ],
			[ 'L UpperArm', 'L Forearm', v( 0.75, - 0.55, 0.35 ) ], [ 'L Forearm', 'L Hand', v( 0.6, - 0.15, 0.8 ) ],
			[ 'R UpperArm', 'R Forearm', v( - 0.7, - 0.6, 0.15 ) ], [ 'R Forearm', 'R Hand', v( - 0.35, - 0.2, 0.9 ) ],
		] );

	}

	// heights from the last GPU read-back, at the points they were actually measured
	readLine() {

		const q = this.query, line = [];
		if ( ! q.cpuValid ) return line;
		for ( let i = 0; i < SAMPLES; i ++ ) {

			const k = ( this.slot + i ) * 4;
			const h = q.cpu[ k ];
			if ( Number.isFinite( h ) && q.resultInputs[ k + 1 ] !== 0 ) line.push( { z: q.resultInputs[ k + 1 ], h } );

		}

		return line;

	}

	crests( line ) {

		const out = [];
		for ( let i = 2; i < line.length - 2; i ++ ) {

			const h = line[ i ].h;
			if ( h < 0.3 || h < line[ i - 1 ].h || h < line[ i + 1 ].h || h < line[ i - 2 ].h || h < line[ i + 2 ].h ) continue;
			const low = Math.min( ...line.slice( Math.max( 0, i - 6 ), i ).map( ( p ) => p.h ) );
			if ( h - low > 0.35 ) out.push( line[ i ] );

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
		const line = this.readLine();
		const crests = this.crests( line );
		const behind = crests.filter( ( c ) => c.z > p.z - 0.3 ).sort( ( a, b ) => a.z - b.z )[ 0 ];
		const axis = ( neg, pos ) => ( inp.down( pos ) ? 1 : 0 ) - ( inp.down( neg ) ? 1 : 0 );
		this.steerCamera( dt );
		if ( inp.hit( 'KeyV' ) ) {

			this.fpv = ! this.fpv;
			this.yaw = this.state === 'ride' ? 0 : this.yaw;
			this.pitch = 0;
			this.say( this.fpv ? '第一视角' : '第三视角', 2 );

		}
		const strafe = axis( 'KeyA', 'KeyD' ), fwd = axis( 'KeyS', 'KeyW' );
		// along the wave, screen right: -x while the camera looks out to sea, +x when turned round
		const viewAz = this.yaw + ( this.fpv && this.state === 'ride' ? this.heading : 0 );
		const side = - strafe * ( Math.cos( viewAz ) >= 0 ? 1 : - 1 );

		this.ready = !! behind && behind.z - p.z < 3.6 && depth > 0.9 && this.state === 'paddle';
		if ( this.state === 'paddle' ) {

			// paddle relative to the camera: W goes where it looks
			const speed = inp.down( 'ShiftLeft' ) || inp.rightDown ? 3.6 : 2.2;
			const s = Math.sin( this.yaw ), c = Math.cos( this.yaw ), n = Math.hypot( strafe, fwd ) || 1;
			this.vx += ( ( s * fwd - c * strafe ) / n * speed - this.vx ) * Math.min( 1, dt * 4 );
			this.vz += ( ( c * fwd + s * strafe ) / n * speed - this.vz ) * Math.min( 1, dt * 4 );
			// free water all the way in: only the sand itself stops the board (sliding along it)
			const dry = ( x, z ) => { const h = this.terrain.heightAt( x, z ); return h > - 0.3 && h > this.terrain.heightAt( p.x, p.z ); };
			if ( ! dry( p.x + this.vx * dt, p.z ) ) p.x += this.vx * dt;
			if ( ! dry( p.x, p.z + this.vz * dt ) ) p.z += this.vz * dt;
			this.phase += dt * ( 2 + Math.hypot( this.vx, this.vz ) * 1.8 );
			if ( inp.hit( 'Space' ) ) {

				if ( this.ready ) {

					this.state = 'ride';
					this.crestZ = behind.z;
					this.face = Math.max( 0.9, Math.min( 2.2, behind.z - p.z ) );
					this.dir = side || ( p.x > SPOT_X ? - 1 : 1 );
					this.rideTime = 0;
					if ( this.fpv ) this.yaw = this.pitch = 0;
					this.say( this.touch ? '起乘!◀▶ 沿浪面走 · ▲▼ 上下浪壁' : '起乘!A/D 沿浪面走 · W/S 上下浪壁' );

				} else if ( depth <= 0.9 ) this.say( '水太浅,往外划一点再起乘' );
				else this.say( this.touch ? '浪还没到:等提示出现再点「起乘」' : '浪还没到:等浪峰贴到身后再起乘' );

			}

		} else {

			this.rideTime += dt;
			// follow the crest: predict with the shallow-water wave speed, correct from the heights
			const c = Math.sqrt( 9.81 * Math.max( 0.5, depth ) );
			this.crestZ -= c * dt;
			const near = crests.filter( ( k ) => Math.abs( k.z - this.crestZ ) < 2.5 )
				.sort( ( a, b ) => Math.abs( a.z - this.crestZ ) - Math.abs( b.z - this.crestZ ) )[ 0 ];
			if ( near ) this.crestZ += ( near.z - this.crestZ ) * Math.min( 1, dt * 7 );
			if ( side ) this.dir = side;
			this.face = Math.max( 0.7, Math.min( 2.8, this.face + fwd * dt * 1.6 ) );
			this.vx += ( this.dir * ( side ? 5 : 3.2 ) - this.vx ) * Math.min( 1, dt * 3 );
			p.x += this.vx * dt;
			const z = this.crestZ - this.face;
			this.vz = - c;
			p.z += ( z - p.z ) * Math.min( 1, dt * 8 );
			if ( depth < 0.6 || inp.hit( 'KeyQ' ) ) {

				this.best = Math.max( this.best, this.rideTime );
				this.say( `滑了 ${ this.rideTime.toFixed( 1 ) } 秒`, 4 );
				this.state = 'paddle';
				this.vz = 0;
				p.z = this.lineupZ;
				p.x = SPOT_X;
				if ( this.fpv ) this.yaw = this.pitch = 0;
				this.vx = 0;

			}

		}

		p.x = Math.max( SPOT_X - 150, Math.min( SPOT_X + 150, p.x ) );
		if ( this.state === 'paddle' ) p.z = Math.min( this.lineupZ + 60, p.z );
		if ( this.state === 'ride' && line.length > 1 ) {

			// The read-back is a few frames old and the face is steep: read the profile where this
			// point of the wave was then (seaward by speed x latency), under the whole board.
			const lag = - this.vz * 0.07;
			const at = ( z ) => {

				let i = 1;
				while ( i < line.length - 1 && line[ i ].z < z ) i ++;
				const a = line[ i - 1 ], b = line[ i ];
				const t = Math.max( 0, Math.min( 1, ( z - a.z ) / ( b.z - a.z || 1 ) ) );
				return a.h + ( b.h - a.h ) * t;

			};
			const z = p.z + lag;
			const deck = Math.max( at( z ), ( at( z - 0.7 ) + at( z + 0.7 ) ) / 2 ) + 0.06;
			p.y += ( deck - p.y ) * Math.min( 1, dt * ( deck > p.y ? 45 : 14 ) );

		} else p.y += ( surfaceY - p.y ) * Math.min( 1, dt * 18 );

		// next read-back: the travel line, the rider and the lens
		for ( let i = 0; i < SAMPLES; i ++ ) q.setPoint( this.slot + i, p.x, p.z + FROM + i * STEP );
		q.setPoint( this.slot + SAMPLES, p.x, p.z );
		q.setPoint( this.slot + SAMPLES + 1, this.camera.position.x, this.camera.position.z );
		q.setPoint( 0, this.camera.position.x, this.camera.position.z );

		this.placeRider( dt, line );
		this.placeCamera( dt );

		this.messageT -= dt;
		this.hud.textContent = this.messageT > 0 ? this.message
			: this.state === 'ride' ? `滑行 ${ this.rideTime.toFixed( 1 ) } 秒`
				: this.ready ? ( this.touch ? '现在点「起乘」!' : '现在点左键或按空格!' ) : `等浪${ this.best ? ` · 最长 ${ this.best.toFixed( 1 ) } 秒` : '' }`;

	}

	placeRider( dt, line ) {

		const p = this.pos, ride = this.state === 'ride';
		const at = ( z ) => {

			let best = null;
			for ( const s of line ) if ( ! best || Math.abs( s.z - z ) < Math.abs( best.z - z ) ) best = s;
			return best ? best.h : p.y;

		};
		const slope = Math.max( - 0.5, Math.min( 0.5, ( at( p.z + 0.8 ) - at( p.z - 0.8 ) ) / 1.6 ) );
		// turn the board smoothly; idle surfers swing back to face the beach
		const target = ride ? Math.atan2( this.vx, - 3.5 ) : this.fpv ? this.yaw : Math.hypot( this.vx, this.vz ) > 0.3 ? Math.atan2( this.vx, this.vz ) : Math.PI;
		const turn = Math.atan2( Math.sin( target - this.heading ), Math.cos( target - this.heading ) );
		this.heading += turn * Math.min( 1, dt * ( ride ? 12 : this.fpv ? 20 : 5 ) );
		const heading = this.heading;
		this.root.position.set( p.x, p.y + ( ride ? 0.04 : 0.1 ), p.z );
		this.root.rotation.set( Math.cos( heading ) > 0 ? - Math.atan( slope ) : Math.atan( slope ), heading, 0, 'YXZ' );
		if ( ! this.model ) return;
		if ( ride ) {

			this.body.rotation.set( 0, ( this.dir > 0 ? 1 : - 1 ) * Math.PI / 2, 0 );
			this.poseStand( 0.08 * this.dir );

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
		const az = this.yaw + ( ride ? this.heading : 0 );
		const fwd = ride ? 0.12 : 0.3, up = ride ? 1.62 : 0.82;
		this.anchorY += ( p.y - this.anchorY ) * ( 1 - Math.pow( 0.0001, dt ) );
		const cam = this.camera.position;
		cam.set( p.x + Math.sin( this.heading ) * fwd, this.anchorY + up, p.z + Math.cos( this.heading ) * fwd );
		const el = - ( ride ? 0.3 : 0.38 ) - this.pitch;
		this.camera.lookAt( new Vector3( cam.x + Math.sin( az ) * Math.cos( el ), cam.y + Math.sin( el ), cam.z + Math.cos( az ) * Math.cos( el ) ) );

	}

	placeCamera( dt ) {

		if ( this.fpv ) return this.placeEyes( dt );

		const p = this.pos, ride = this.state === 'ride', q = this.query;
		const off = ride ? new Vector3( - this.dir * 2.4, 2.0, - 5.8 ) : new Vector3( 0.6, 2.2, - 6.2 );
		const look = ride ? new Vector3( this.dir * 0.8, 0.8, 0 ) : new Vector3( 0, 0.5, 3.5 );
		const e = 1 - Math.pow( 0.02, dt );
		this.camOff.lerp( off, e );
		this.lookOff.lerp( look, e );
		this.anchorY += ( p.y - this.anchorY ) * ( 1 - Math.pow( 0.002, dt ) );
		// orbit the follow offset round the rider by the mouse angles
		const pivot = 0.7, o = this.camOff;
		const flat = Math.hypot( o.x, o.z ), dist = Math.hypot( flat, o.y - pivot ) * this.zoom;
		const el = Math.max( - 0.05, Math.min( 1.3, Math.atan2( o.y - pivot, flat ) + this.pitch ) );
		const az = Math.atan2( o.x, o.z ) + this.yaw;
		const cam = this.camera.position;
		cam.set( p.x + Math.sin( az ) * Math.cos( el ) * dist, this.anchorY + pivot + Math.sin( el ) * dist, p.z + Math.cos( az ) * Math.cos( el ) * dist );
		const w = q.cpuValid ? q.cpu[ ( this.slot + SAMPLES + 1 ) * 4 ] : 0;
		if ( Number.isFinite( w ) && cam.y < w + 0.9 ) cam.y = w + 0.9;
		cam.y = Math.max( cam.y, this.terrain.heightAt( cam.x, cam.z ) + 0.7 );
		const l = this.lookOff, s = Math.sin( this.yaw ), c = Math.cos( this.yaw );
		this.camera.lookAt( new Vector3( p.x + l.x * c + l.z * s, this.anchorY + l.y, p.z - l.x * s + l.z * c ) );

	}

}

function buildBoard() {

	const deck = { color: 0xf2efe4, rough: 0.25 };
	return mergePrepared( [
		prepare( sphere( 1, 32, 16 ), { ...deck, matrix: mat4( 0, 0, 0, 0, 0, 0, 0.3, 0.055, 1.15 ) } ),
		prepare( box( 0.045, 0.012, 1.9 ), { color: 0xd4552f, rough: 0.3, matrix: mat4( 0, 0.055, 0 ) } ),
		prepare( box( 0.012, 0.13, 0.16 ), { color: 0x1c2b33, rough: 0.4, matrix: mat4( 0, - 0.09, - 0.85, 0.4 ) } ),
	] );

}
