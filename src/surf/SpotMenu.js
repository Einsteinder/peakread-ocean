// Choosing where to surf: a strip of spot cards on the start screen, and the same strip over the
// game (Esc, N or the button in the corner). The coast is built at start-up, so another spot reloads the page.
import { SPOTS, rememberSpot } from './Spots.js';

const CSS = `
.spots { display:flex; flex-wrap:wrap; justify-content:center; gap:10px; max-width:min(1000px, 94vw); margin:0 auto }
.spots button { flex:0 0 auto; width:132px; padding:10px 11px 11px; text-align:left; cursor:pointer; color:#fff; font:13px/1.35 system-ui, sans-serif;
	background:rgba(8,16,26,.56); border:1px solid rgba(255,255,255,.16); border-radius:14px; backdrop-filter:blur(10px); -webkit-backdrop-filter:blur(10px); transition:background .15s, border-color .15s }
.spots button:hover { background:rgba(24,44,62,.72); border-color:rgba(255,255,255,.4) }
.spots button:focus-visible { outline:2px solid #7ff0e2; outline-offset:2px }
.spots button.on { border-color:#7ff0e2; background:rgba(20,74,78,.72) }
.spots b { display:block; font-size:17px; font-weight:650 }
.spots small { display:block; font-size:12px; opacity:.78 }
.spots i { font-style:normal; color:#8ff3e6 }
.spot-note { min-height:1.4em; margin:2px 16px 0; color:#fff; font:14px/1.4 system-ui, sans-serif; text-align:center; text-shadow:0 1px 4px rgba(0,0,0,.75) }
#spot-menu { position:fixed; inset:0; z-index:60; display:flex; flex-direction:column; align-items:center; justify-content:center; gap:14px; background:rgba(3,10,16,.55) }
#spot-menu[hidden] { display:none }
#spot-menu h2 { margin:0; color:#fff; font:600 24px system-ui, sans-serif }
#spot-menu .close { padding:9px 22px; border:1px solid rgba(255,255,255,.35); border-radius:99px; background:rgba(5,15,25,.6); color:#fff; font:15px system-ui, sans-serif; cursor:pointer }
#spot-open { position:fixed; left:18px; top:18px; z-index:31; padding:9px 15px; border:1px solid rgba(255,255,255,.28); border-radius:99px; background:rgba(5,15,25,.55); color:#fff; font:14px system-ui, sans-serif; cursor:pointer }
#spot-open:hover { background:rgba(24,44,62,.8); border-color:rgba(255,255,255,.5) }
#spot-open kbd { margin-left:8px; padding:1px 6px; border:1px solid rgba(255,255,255,.35); border-radius:5px; font:12px system-ui, sans-serif }
@media (max-width:760px), (max-height:520px) {
	.spots { flex-wrap:nowrap; justify-content:flex-start; overflow-x:auto; overscroll-behavior-x:contain; width:100vw; max-width:100vw; margin:0 calc(50% - 50vw); box-sizing:border-box; padding:4px 16px 8px; scrollbar-width:none; touch-action:pan-x }
	.spots::-webkit-scrollbar { display:none }
	.spots button { width:136px }
}`;

export class SpotMenu {

	// current: the spot whose coast is loaded
	// resume: called when the player goes back to surfing
	constructor( current, resume = () => {} ) {

		this.current = current;
		this.resume = resume;
		const css = document.createElement( 'style' );
		css.textContent = CSS;
		document.head.appendChild( css );
		this.el = document.createElement( 'div' );
		this.el.id = 'spot-menu';
		this.el.hidden = true;
		this.el.innerHTML = '<h2>Change spot</h2>';
		this.el.appendChild( this.strip( () => this.back() ) );
		const close = document.createElement( 'button' );
		close.className = 'close';
		close.textContent = 'Keep surfing';
		close.onclick = () => this.back();
		this.el.appendChild( close );
		// the tap that opened the menu ends as a click on it: that one must not close it again
		this.el.addEventListener( 'click', ( e ) => e.target === this.el && performance.now() - this.since > 500 && this.close() );
		window.addEventListener( 'keydown', ( e ) => {

			if ( e.key !== 'Escape' || e.repeat || this.starting ) return;
			if ( ! this.open ) this.show();
			else if ( performance.now() - this.since > 300 ) this.close();

		} );
		// a captured mouse: the browser keeps Esc for itself and only lets go of the pointer
		document.addEventListener( 'pointerlockchange', () => {

			if ( ! document.pointerLockElement && document.hasFocus() && ! this.starting ) this.show();

		} );
		document.body.appendChild( this.el );

	}

	// the corner button that says where you are and opens the menu (a phone has its own)
	button() {

		const b = document.createElement( 'button' );
		b.id = 'spot-open';
		b.innerHTML = `${ this.current.name } · Change spot<kbd>Esc</kbd>`;
		b.onclick = () => {

			b.blur();
			this.show();

		};
		document.body.appendChild( b );

	}

	// the start screen has the cards already
	get starting() {

		return !! document.querySelector( '.tw-root.is-starting, #loader:not(.tw-hidden)' );

	}

	get open() {

		return ! this.el.hidden;

	}

	show() {

		if ( document.pointerLockElement ) document.exitPointerLock();
		if ( ! this.open ) this.since = performance.now();
		this.el.hidden = false;
		this.el.querySelector( '.on' ).scrollIntoView( { inline: 'center', block: 'nearest' } );

	}

	close() {

		this.el.hidden = true;

	}

	back() {

		this.close();
		this.resume();

	}

	// onSame: what a click on the loaded spot does
	strip( onSame ) {

		const box = document.createElement( 'div' ), row = document.createElement( 'div' ), note = document.createElement( 'div' );
		row.className = 'spots';
		note.className = 'spot-note';
		const tell = ( s ) => note.textContent = s.note + ( /^(Left|Right) /.test( s.shape ) ? ' (left and right as the surfer sees it, facing the beach)' : '' );
		for ( const s of SPOTS ) {

			const b = document.createElement( 'button' );
			b.type = 'button';
			b.dataset.spot = s.id;
			b.className = s === this.current ? 'on' : '';
			b.innerHTML = `<small>${ s.region }</small><b>${ s.name }</b><small>${ s.shape }</small><small><i>${ s.level }</i>${ s === this.current ? ' · here now' : '' }</small>`;
			b.addEventListener( 'pointerenter', () => tell( s ) );
			b.addEventListener( 'focus', () => tell( s ) );
			// Enter / Space on a card picks it; without this the start screen would take the key
			b.addEventListener( 'click', ( e ) => {

				if ( s === this.current ) return onSame( e );
				e.stopPropagation();
				this.go( s, note );

			} );
			row.appendChild( b );

		}
		row.addEventListener( 'pointerleave', () => tell( this.current ) );
		tell( this.current );
		// on a phone the row scrolls: start with the loaded spot in view
		new ResizeObserver( ( _, seen ) => {

			if ( ! row.clientWidth ) return;
			const on = row.querySelector( '.on' );
			row.scrollLeft = on.offsetLeft - row.offsetLeft - ( row.clientWidth - on.offsetWidth ) / 2;
			seen.disconnect();

		} ).observe( row );
		box.append( row, note );
		return box;

	}

	go( spot, note ) {

		rememberSpot( spot );
		if ( note ) note.textContent = `Heading to ${ spot.name }…`;
		const url = new URL( location.href );
		url.searchParams.set( 'spot', spot.id );
		location.href = url.href;

	}

}
