// Playing on a phone: a thumb stick, round action buttons that change with what the surfer is doing,
// and a picture as sharp as the phone can draw at a steady rate.

const CSS = `
#surf-touch { --b:env(safe-area-inset-bottom); --l:env(safe-area-inset-left); --r:env(safe-area-inset-right); --t:env(safe-area-inset-top) }
#surf-touch * { box-sizing:border-box; touch-action:none; user-select:none; -webkit-user-select:none; -webkit-touch-callout:none; -webkit-tap-highlight-color:transparent }
#surf-touch button, #surf-touch .stick { position:fixed; z-index:31; border-radius:50%; border:1px solid rgba(255,255,255,.38); background:rgba(6,20,32,.34); color:#fff; padding:0; font:600 16px system-ui, sans-serif; text-shadow:0 1px 3px rgba(0,0,0,.55); transition:transform .08s, background .15s, opacity .2s, box-shadow .2s }
#surf-touch button.on { transform:scale(.92); background:rgba(127,240,226,.42) }
#surf-touch .stick { left:calc(18px + var(--l)); bottom:calc(24px + var(--b)); width:136px; height:136px }
#surf-touch .knob { position:absolute; left:50%; top:50%; width:58px; height:58px; margin:-29px; border-radius:50%; background:rgba(255,255,255,.5); box-shadow:0 2px 10px rgba(0,0,0,.3); pointer-events:none }
#surf-touch [data-key=Space] { right:calc(18px + var(--r)); bottom:calc(24px + var(--b)); width:92px; height:92px; font-size:20px }
#surf-touch [data-key=ShiftLeft] { right:calc(120px + var(--r)); bottom:calc(20px + var(--b)); width:68px; height:68px }
#surf-touch [data-key=KeyC], #surf-touch [data-key=KeyQ] { right:calc(30px + var(--r)); bottom:calc(128px + var(--b)); width:68px; height:68px }
#surf-touch .small { right:calc(12px + var(--r)); width:46px; height:46px; font-size:12.5px }
#surf-touch [data-key=KeyV] { top:calc(88px + var(--t)) }
#surf-touch [data-key=KeyR] { top:calc(142px + var(--t)) }
#surf-touch [data-key=KeyN] { top:calc(196px + var(--t)) }
#surf-touch:not([data-state=ride]) [data-key=KeyQ], #surf-touch[data-state=ride] :is([data-key=KeyC], [data-key=ShiftLeft], [data-key=Space]) { opacity:0; pointer-events:none }
#surf-touch[data-cue=up] [data-key=Space], #surf-touch[data-cue=duck] [data-key=KeyC] { background:rgba(64,214,196,.72); border-color:#c9fff6; box-shadow:0 0 0 6px rgba(127,240,226,.28), 0 0 26px rgba(127,240,226,.65) }
body.surf-phone .tw-start-cta .tw-ico { display:none }
body.surf-phone { position:fixed; inset:0; overscroll-behavior:none }
body.surf-phone #surf-hud { bottom:calc(214px + env(safe-area-inset-bottom)) !important; width:max-content; max-width:90vw; white-space:normal !important; text-align:center }
@media (orientation:landscape) {
	#surf-touch [data-key=KeyV] { top:calc(12px + var(--t)) }
	#surf-touch [data-key=KeyR] { top:calc(12px + var(--t)); right:calc(66px + var(--r)) }
	#surf-touch [data-key=KeyN] { top:calc(12px + var(--t)); right:calc(120px + var(--r)) }
	body.surf-phone #surf-hud { bottom:calc(18px + env(safe-area-inset-bottom)) !important; max-width:44vw }
}`;

export class TouchPad {

	// input: the same key sets the keyboard fills
	constructor( input ) {

		this.input = input;
		const css = document.createElement( 'style' );
		css.textContent = CSS;
		document.head.appendChild( css );
		document.body.classList.add( 'surf-phone' );
		this.el = document.createElement( 'div' );
		this.el.id = 'surf-touch';
		this.stick();
		this.button( 'Pop up', 'Space' );
		this.button( 'Sprint', 'ShiftLeft' );
		this.button( 'Dive', 'KeyC' );
		this.button( 'Exit', 'KeyQ' );
		this.button( 'View', 'KeyV', 'small' );
		this.button( 'Reset', 'KeyR', 'small' );
		this.button( 'Spots', 'KeyN', 'small' );
		document.body.appendChild( this.el );

	}

	// state: what the surfer is doing; cue: the button to press now ('up', 'duck' or '')
	show( state, cue ) {

		if ( this.el.dataset.state !== state ) this.el.dataset.state = state;
		if ( this.el.dataset.cue !== cue ) this.el.dataset.cue = cue;

	}

	hold( el, down, move, up ) {

		let id = null;
		el.addEventListener( 'pointerdown', ( e ) => {

			e.preventDefault();
			if ( id !== null ) return;
			id = e.pointerId;
			// a finger sliding off should not let go; not every browser allows capture here
			try {

				el.setPointerCapture( id );

			} catch {}
			down( e );

		} );
		el.addEventListener( 'pointermove', ( e ) => e.pointerId === id && move?.( e ) );
		for ( const t of [ 'pointerup', 'pointercancel', 'lostpointercapture' ] ) el.addEventListener( t, ( e ) => {

			if ( e.pointerId !== id ) return;
			id = null;
			up( e );

		} );
		el.addEventListener( 'contextmenu', ( e ) => e.preventDefault() );

	}

	button( label, code, kind = '' ) {

		const b = document.createElement( 'button' );
		b.type = 'button';
		b.textContent = label;
		b.dataset.key = code;
		b.className = kind;
		this.hold( b, () => {

			this.input.keys.add( code );
			this.input.pressed.add( code );
			b.classList.add( 'on' );

		}, null, () => {

			this.input.keys.delete( code );
			b.classList.remove( 'on' );

		} );
		this.el.appendChild( b );

	}

	stick() {

		const base = document.createElement( 'div' ), knob = document.createElement( 'div' ), keys = this.input.keys;
		base.className = 'stick';
		knob.className = 'knob';
		base.appendChild( knob );
		const move = ( e ) => {

			const r = base.getBoundingClientRect(), R = r.width / 2;
			let x = ( e.clientX - r.x ) / R - 1, y = ( e.clientY - r.y ) / R - 1;
			const n = Math.hypot( x, y );
			if ( n > 1 ) x /= n, y /= n;
			knob.style.transform = `translate(${ x * R * 0.62 }px, ${ y * R * 0.62 }px)`;
			// how far it is pushed, for carving; the keys below still drive paddling
			const far = Math.min( 1, n ), soft = far < 0.12 ? 0 : ( far - 0.12 ) / 0.88 / far;
			this.input.stick = { x: x * soft, y: - y * soft };
			for ( const [ code, on ] of [ [ 'KeyA', x < - 0.35 ], [ 'KeyD', x > 0.35 ], [ 'KeyW', y < - 0.35 ], [ 'KeyS', y > 0.35 ] ] ) keys[ on ? 'add' : 'delete' ]( code );

		};
		this.hold( base, move, move, () => {

			knob.style.transform = '';
			this.input.stick = null;
			for ( const code of [ 'KeyA', 'KeyD', 'KeyW', 'KeyS' ] ) keys.delete( code );

		} );
		this.el.appendChild( base );

	}

}

// [ canvas pixels per screen point, scene resolution relative to the canvas ]
const LEVELS = [ [ 1, 0.7 ], [ 1.25, 0.7 ], [ 1.5, 0.65 ], [ 2, 0.5 ], [ 2, 0.65 ], [ 2.5, 0.6 ] ];
const FIRST = 3, KEY = 'surf-picture';

// Starts sharp and settles on the best picture this phone holds at a steady rate; remembered for next time.
export class PhonePicture {

	constructor( app ) {

		this.app = app;
		let saved = NaN;
		try {

			saved = parseInt( localStorage.getItem( KEY ), 10 );

		} catch {}
		this.top = LEVELS.length - 1;
		while ( this.top > 0 && LEVELS[ this.top ][ 0 ] > Math.max( 1, devicePixelRatio ) ) this.top --;
		this.set( Number.isFinite( saved ) ? saved : FIRST );
		this.wait = 5; // the first seconds are loading, not the picture

	}

	set( level ) {

		this.level = Math.max( 0, Math.min( this.top, level ) );
		const [ out, inside ] = LEVELS[ this.level ];
		this.app.engine.setRenderScale( out );
		this.app.setRenderScale( inside );
		this.wait = 1.5;
		this.time = this.frames = 0;
		try {

			localStorage.setItem( KEY, this.level );

		} catch {}

	}

	update( dt ) {

		if ( document.hidden ) return;
		if ( this.wait > 0 ) {

			this.wait -= dt;
			return;

		}

		this.time += dt;
		this.frames ++;
		const fps = this.frames / this.time;
		if ( this.time > 2.5 && fps < 27 && this.level > 0 ) {

			this.top = this.level - 1; // too much for this phone: do not try it again
			this.set( this.top );

		} else if ( this.time > 6 ) {

			if ( fps > 54 && this.level < this.top ) this.set( this.level + 1 );
			this.time = this.frames = 0;

		}

	}

}
