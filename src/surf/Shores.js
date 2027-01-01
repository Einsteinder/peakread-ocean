import { Vector3 } from '../engine/index.js';
import { smoothstep, lerp } from '../util/Noise.js';
import { gablePart, quad01Part, slabPart } from '../world/village/GeoBuilder.js';
import { HARD, WOOD, lin } from '../world/Props.js';

// What stands behind each surf spot: one builder per beach, modelled by eye on photographs of the
// real places (proportions and materials, not a survey, and no real signs or brands). They are
// seen from the line-up, 80 m and more away, so everything is plain boxes, slabs and cylinders.
//
// Directions as in Spots.js: the water line is at z = -42, land is -z, +x is the surfer's right.
// Every builder gets a Kit and may: level the ground, build, and ask for plants (kit.plant).

const V = ( x, y, z ) => new Vector3( x, y, z );
const UP = V( 0, 1, 0 );
const PI2 = Math.PI / 2;
const WHITE = lin( 0xf0eee8 ), CONCRETE = lin( 0xa9a59b ), ASPHALT = lin( 0x4a4a4b ), DARK = lin( 0x23262a ), STEEL = lin( 0x8d9396 );
const END = 880; // how far the built-up coast runs on, either way

class Kit {

	constructor( { B, terrain, rand, lights } ) {

		Object.assign( this, { B, T: terrain, rand, lights } );
		this.footprints = [];
		this.roads = [];
		this.plants = {};

	}

	g( x, z ) {

		return this.T.heightAt( x, z );

	}

	foot( x, z, r ) {

		this.footprints.push( { x, z, r } );

	}

	// sink: share of the height buried in the ground (a low crown reads as scrub)
	plant( kind, x, z, s = 1, sink = 0 ) {

		( this.plants[ kind ] ||= [] ).push( [ x, z, s, sink ] );

	}

	// level the ground in a strip to height h (number or f(x)), optionally as sand or bare ground
	grade( x0, x1, z0, z1, h, { fall = 6, sand, path } = {} ) {

		const T = this.T, o = T.origin, n = T.res;
		for ( let j = Math.floor( z0 - fall - o ); j <= z1 + fall - o; j ++ ) for ( let i = Math.max( 0, Math.floor( x0 - fall - o ) ); i <= Math.min( n - 1, x1 + fall - o ); i ++ ) {

			const x = o + i + 0.5, z = o + j + 0.5, k = j * n + i;
			const d = Math.hypot( Math.max( x0 - x, x - x1, 0 ), Math.max( z0 - z, z - z1, 0 ) );
			const t = 1 - smoothstep( 0, fall, d );
			if ( t <= 0 ) continue;
			T.heights[ k ] = lerp( T.heights[ k ], typeof h === 'function' ? h( x ) : h, t );
			T.rock[ k ] *= 1 - t;
			T.scarp[ k ] *= 1 - t;
			if ( sand !== undefined ) T.sand[ k ] = lerp( T.sand[ k ], sand * 255, t );
			if ( path !== undefined ) T.path[ k ] = Math.max( T.path[ k ], path * 255 * t );

		}

	}

	// ---------------------------------------------------------------- primitives

	// plain painted / plastered / concrete box
	solid( x, y, z, sx, sy, sz, tint, o = {} ) {

		this.B.box( 'hard', x, y, z, sx, sy, sz, { ...o, tint, data: HARD( this.rand.next(), 0, o.metal || 0, o.rough ?? 0.9 ) } );

	}

	// timber box; pattern 1 = shingle courses / lap siding
	wood( x, y, z, sx, sy, sz, tint, o = {} ) {

		this.B.box( 'wood', x, y, z, sx, sy, sz, { ...o, tint, data: WOOD( this.rand.next(), o.weather ?? 0.5, o.paint ?? 0.85, o.pattern || 0 ) } );

	}

	pole( x, y, z, r, h, tint, o = {} ) {

		this.B.cyl( 'hard', x, y, z, o.top ?? r, r, h, { segs: o.segs || 7, ...o, tint, data: HARD( this.rand.next(), o.rust || 0, o.metal || 0, o.rough ?? 0.7 ) } );

	}

	rod( a, b, r, tint ) {

		this.B.rod( 'hard', a, b, r, r, { segs: 5, tint, data: HARD( this.rand.next(), 0, 0, 0.7 ) } );

	}

	// window on a wall facing +z (ry turns it), centred at x, y
	win( x, y, z, w, h, { frame = WHITE, ry = 0, simple = false, bars = 1 } = {} ) {

		const B = this.B, r = this.rand;
		B.pushAt( x, y, z, ry );
		if ( ! simple ) this.solid( 0, 0, 0.02, w + 0.22, h + 0.22, 0.07, frame, { skip: 32, rough: 0.6 } );
		B.part( 'glass', quad01Part( w, h ), 0, 0, 0.065, { tint: r.pick( CURTAINS ), data: [ r.next(), 0, r.chance( 0.4 ) ? 1 : 0, 0 ] } );
		if ( ! simple ) for ( let i = 1; i <= bars; i ++ ) this.solid( - w / 2 + w * i / ( bars + 1 ), 0, 0.075, 0.06, h, 0.03, frame, { skip: 32, rough: 0.6 } );
		B.pop();

	}

	// railing along x: posts, rails and balusters
	rail( x0, x1, y, z, { tint = WHITE, h = 1, gap = 0.3, solid = false, glass = false } = {} ) {

		const L = x1 - x0, c = ( x0 + x1 ) / 2;
		if ( solid || glass ) {

			this.solid( c, y + h * 0.48, z, L, h * 0.9, 0.06, glass ? lin( 0x86a3ab ) : tint, { rough: glass ? 0.12 : 0.85 } );
			this.solid( c, y + h, z, L, 0.06, 0.1, glass ? STEEL : tint );
			return;

		}

		this.solid( c, y + h, z, L, 0.07, 0.1, tint );
		this.solid( c, y + 0.14, z, L, 0.05, 0.06, tint );
		const n = Math.max( 2, Math.round( L / gap ) );
		for ( let i = 0; i <= n; i ++ ) this.solid( x0 + L * i / n, y + h / 2, z, i % 6 ? 0.045 : 0.1, h, 0.05, tint, { skip: 12 } );

	}

	// ---------------------------------------------------------------- roofs (local frame, centred)

	// ridge along z, slopes falling to +-x; courses = shingles, else tiles / metal sheets
	gable( w, d, y, rise, { over = 0.45, color, wall, tile = false, pattern = 1 } ) {

		const s = Math.hypot( w / 2, rise ), a = Math.atan2( rise, w / 2 ), L = s + over;
		for ( const k of [ - 1, 1 ] ) {

			const o = { grain: tile ? 0 : 2, rz: - k * a };
			const mid = L / 2, x = k * mid * Math.cos( a ), yy = y + rise - mid * Math.sin( a ) + 0.08;
			if ( tile ) this.B.box( 'roofMetal', x, yy, 0, L, 0.14, d + 2 * over, { ...o, tint: color, data: [ this.rand.next(), - 0.6, 0, 0 ] } );
			else this.wood( x, yy, 0, L, 0.14, d + 2 * over, color, { ...o, pattern: 1 } );

		}

		this.B.part( 'wood', gablePart( w - 0.02, rise - 0.02, d - 0.04 ), 0, y, 0, { tint: wall, data: WOOD( this.rand.next(), 0.5, 0.85, pattern ) } );
		// barge boards
		for ( const k of [ - 1, 1 ] ) for ( const e of [ - 1, 1 ] ) this.B.beam( 'hard', [ 0, y + rise + 0.02, e * ( d / 2 + over ) ], [ k * L * Math.cos( a ), y + rise - L * Math.sin( a ) + 0.02, e * ( d / 2 + over ) ], 0.06, 0.24, { tint: WHITE, data: HARD( 0.5, 0, 0, 0.7 ) } );

	}

	// barn roof with two slopes a side
	gambrel( w, d, y, rise, { over = 0.35, color, wall, pattern = 1 } ) {

		const h = w / 2, kx = h * 0.68, ky = rise * 0.72;
		const line = [ [ h + 0.15, - 0.15 ], [ kx, ky ], [ 0, rise ] ];
		for ( const k of [ - 1, 1 ] ) for ( let i = 0; i < 2; i ++ ) {

			const [ ax, ay ] = line[ i ], [ bx, by ] = line[ i + 1 ], L = Math.hypot( bx - ax, by - ay ) + 0.1;
			this.wood( k * ( ax + bx ) / 2, y + ( ay + by ) / 2 + 0.07, 0, L, 0.14, d + 2 * over, color, { grain: 2, rz: - k * Math.atan2( by - ay, ax - bx ), pattern: 1 } );

		}

		const face = slabPart( [ V( - h, 0, d / 2 ), V( h, 0, d / 2 ), V( kx, ky, d / 2 ), V( 0, rise, d / 2 ), V( - kx, ky, d / 2 ) ], d, V( 1, 0, 0 ), V( 0, 0, 1 ) );
		this.B.part( 'wood', face, 0, y, 0, { tint: wall, data: WOOD( this.rand.next(), 0.5, 0.85, pattern ) } );

	}

	hip( w, d, y, rise, { over = 0.5, color, tile = true } ) {

		const a = w / 2 + over, b = d / 2 + over, rx = Math.max( 0, a - b ), rz = Math.max( 0, b - a ), Y = y + rise;
		const P = [ V( - a, y, b ), V( a, y, b ), V( a, y, - b ), V( - a, y, - b ) ], R0 = V( - rx, Y, rz ), R1 = V( rx, Y, rz ), R2 = V( rx, Y, - rz ), R3 = V( - rx, Y, - rz );
		const faces = rx > 0 ? [ [ P[ 0 ], P[ 1 ], R1, R0 ], [ P[ 1 ], P[ 2 ], R1 ], [ P[ 2 ], P[ 3 ], R0, R1 ], [ P[ 3 ], P[ 0 ], R0 ] ]
			: rz > 0 ? [ [ P[ 0 ], P[ 1 ], R0 ], [ P[ 1 ], P[ 2 ], R2, R0 ], [ P[ 2 ], P[ 3 ], R2 ], [ P[ 3 ], P[ 0 ], R0, R2 ] ]
				: [ [ P[ 0 ], P[ 1 ], R0 ], [ P[ 1 ], P[ 2 ], R0 ], [ P[ 2 ], P[ 3 ], R0 ], [ P[ 3 ], P[ 0 ], R0 ] ];
		const dirs = [ V( 0, rise, - 1 ), V( - 1, rise, 0 ), V( 0, rise, 1 ), V( 1, rise, 0 ) ];
		faces.forEach( ( f, i ) => this.B.slab( tile ? 'roofMetal' : 'hard', f, 0.14, { up: UP, uDir: dirs[ i ], tint: color, data: tile ? [ this.rand.next(), - 0.6, 0, 0 ] : HARD( this.rand.next(), 0, 0, 0.95 ) } ) );

	}

	// ---------------------------------------------------------------- buildings

	// wooden beach house, front = +z. roof: front (gable to the sea), side, gambrel, hip, flat
	house( { x, z, yaw = 0, w, d, stories = 2, wall, trim = WHITE, roof = 'front', roofColor = lin( 0x6d7073 ), rise, decks = true, pattern = 1, tile = false, far = false, lift = 0.7, chimney = false, accent = DARK } ) {

		const B = this.B, r = this.rand, sh = 2.9, H = stories * sh;
		const ground = Math.min( this.g( x - w / 2, z ), this.g( x + w / 2, z ), this.g( x, z + d / 2 ), this.g( x, z - d / 2 ) );
		const y0 = Math.max( this.g( x, z ), this.g( x, z + d / 2 ), this.g( x, z - d / 2 ) ) + lift;
		this.foot( x, z, Math.max( w, d ) / 2 + 1 );
		B.pushAt( x, 0, z, yaw );
		this.solid( 0, ( y0 + ground - 0.6 ) / 2, 0, w - 0.2, y0 - ground + 0.6, d - 0.2, CONCRETE );
		this.wood( 0, y0 + H / 2, 0, w, H, d, wall, { grain: 0, pattern, skip: 12 } );
		const y1 = y0 + H;
		rise = rise || ( roof === 'gambrel' ? 3.4 : roof === 'hip' ? 1.9 : ( roof === 'side' ? d : w ) * 0.3 );
		if ( ! far ) {

			for ( const s of [ - 1, 1 ] ) for ( const e of [ - 1, 1 ] ) this.solid( s * w / 2, y0 + H / 2, e * d / 2, 0.24, H, 0.24, trim, { skip: 12, rough: 0.7 } );
			for ( let i = 1; i <= stories; i ++ ) this.solid( 0, y0 + i * sh - 0.12, 0, w + 0.1, 0.24, d + 0.1, trim, { skip: 12, rough: 0.7 } );

		}

		// front windows and doors: wide openings on the decks
		const bays = Math.max( 2, Math.round( w / 3 ) );
		for ( let i = 0; i < stories; i ++ ) for ( let k = 0; k < bays; k ++ ) {

			const cx = ( ( k + 0.5 ) / bays - 0.5 ) * ( w - 0.8 ), door = decks && ( k + i ) % 2 === 0;
			const hh = door ? 2.1 : 1.5;
			this.win( cx, y0 + i * sh + ( door ? 1.15 : 1.6 ), d / 2, Math.min( w / bays - 0.7, door ? 2.2 : 1.6 ), hh, { frame: trim, simple: far } );

		}

		if ( ! far ) for ( const s of [ - 1, 1 ] ) for ( let i = 0; i < stories; i ++ ) for ( let k = 0; k < 2; k ++ ) this.win( s * w / 2, y0 + i * sh + 1.6, ( k - 0.5 ) * d * 0.45, 1, 1.4, { frame: trim, ry: s * PI2 } );

		if ( decks ) for ( let i = 0; i < stories; i ++ ) {

			const y = y0 + i * sh, dd = i === 0 ? 2.6 : 2.1, ww = i === stories - 1 && stories > 2 ? w * 0.6 : w;
			this.wood( 0, y - 0.1, d / 2 + dd / 2, ww, 0.2, dd, lin( 0xa59c8d ), { grain: 0, paint: 0.3 } );
			if ( far ) this.solid( 0, y + 0.5, d / 2 + dd, ww, 0.9, 0.06, trim );
			else {

				this.rail( - ww / 2, ww / 2, y, d / 2 + dd, { tint: trim } );
				for ( const s of [ - 1, 1 ] ) {

					this.solid( s * ww / 2, y + 1, d / 2 + dd / 2, 0.06, 0.07, dd, trim );
					this.solid( s * ww / 2, y + 0.5, d / 2 + dd / 2, 0.06, 0.07, dd, trim );

				}

			}

			for ( let k = 0; k <= ( far ? 1 : 3 ); k ++ ) {

				const px = ( k / ( far ? 1 : 3 ) - 0.5 ) * ( ww - 0.2 ), b = i === 0 ? ground - 0.5 : y - sh;
				this.solid( px, ( y + b ) / 2, d / 2 + dd - 0.1, 0.18, y - b, 0.18, trim, { skip: 12 } );

			}

		}

		if ( roof === 'flat' ) {

			this.solid( 0, y1 + 0.3, 0, w + 0.3, 0.6, d + 0.3, trim );

		} else if ( roof === 'hip' ) this.hip( w, d, y1, rise, { color: roofColor, tile } );
		else if ( roof === 'gambrel' ) this.gambrel( w, d, y1, rise, { color: roofColor, wall, pattern } );
		else if ( roof === 'side' ) {

			B.pushAt( 0, 0, 0, PI2 );
			this.gable( d, w, y1, rise, { color: roofColor, wall, tile, pattern } );
			B.pop();
			// dormers looking out to sea
			if ( ! far && w > 8 && ! tile ) for ( const s of [ - 1, 1 ] ) {

				B.pushAt( s * w * 0.24, 0, d * 0.24 );
				this.wood( 0, y1 + rise * 0.55, 0, 1.9, 1.5, d * 0.24, wall, { grain: 0, pattern } );
				this.win( 0, y1 + rise * 0.55 + 0.1, d * 0.12, 1.1, 1, { frame: trim } );
				this.gable( 1.9, d * 0.26, y1 + rise * 0.55 + 0.75, 0.7, { color: roofColor, wall, over: 0.2, pattern } );
				B.pop();

			}

		} else this.gable( w, d, y1, rise, { color: roofColor, wall, tile, pattern } );

		if ( ( roof === 'front' || roof === 'gambrel' ) && ! far ) this.win( 0, y1 + rise * 0.36, d / 2 - 0.02, 1.2, 1.2, { frame: trim } );
		if ( chimney ) {

			this.solid( w * 0.32, y1 + rise * 0.6, - d * 0.1, 0.9, rise + 1.4, 0.7, lin( 0x8f5f4c ) );
			this.solid( w * 0.32, y1 + rise * 1.1 + 0.75, - d * 0.1, 1.05, 0.18, 0.85, CONCRETE );

		}

		B.pop();
		return { y0, y1 };

	}

	// multi-storey plastered block with balconies on the sea side
	block( { x, z, yaw = 0, w, d, stories, sh = 3.05, wall, slab = WHITE, rail = 'solid', railColor = WHITE, bays, cap = 'flat', capColor, fins = false, depth = 1.5, shop = null, far = false, tank = true } ) {

		const B = this.B, r = this.rand, y0 = this.g( x, z ) + 0.15, H = stories * sh;
		bays = bays || Math.max( 2, Math.round( w / 3.8 ) );
		this.foot( x, z, Math.hypot( w, d ) / 2 );
		B.pushAt( x, 0, z, yaw );
		this.solid( 0, y0 + H / 2 - 1, 0, w, H + 2, d, wall );
		const bw = w / bays;
		for ( let i = 0; i < stories; i ++ ) {

			const y = y0 + i * sh;
			for ( let k = 0; k < bays; k ++ ) this.win( ( k + 0.5 ) * bw - w / 2, y + ( i === 0 && shop ? 1.35 : 1.2 ), d / 2, bw * ( i === 0 && shop ? 0.84 : 0.66 ), i === 0 && shop ? 2.4 : 2.2, { frame: slab, simple: far } );
			if ( i > 0 ) {

				this.solid( 0, y - 0.1, d / 2 + depth / 2, w, 0.22, depth, slab );
				if ( rail === 'bars' && ! far ) this.rail( - w / 2, w / 2, y, d / 2 + depth, { tint: railColor, gap: 0.4 } );
				else this.rail( - w / 2, w / 2, y, d / 2 + depth, { tint: railColor, solid: rail !== 'glass', glass: rail === 'glass' } );

			}

			if ( ! far ) for ( const s of [ - 1, 1 ] ) for ( let k = 0; k < Math.max( 1, Math.round( d / 5 ) ); k ++ ) this.win( s * w / 2, y + 1.5, ( ( k + 0.5 ) / Math.max( 1, Math.round( d / 5 ) ) - 0.5 ) * d, 1.3, 1.4, { frame: slab, ry: s * PI2 } );

		}

		if ( fins ) for ( let k = 0; k <= bays; k ++ ) this.solid( k * bw - w / 2, y0 + H / 2, d / 2 + depth / 2, 0.22, H, depth, wall, { skip: 12 } );
		if ( shop ) this.B.box( 'hard', 0, y0 + 2.9, d / 2 + 1.1, w, 0.12, 2.4, { rx: 0.16, tint: shop, data: HARD( r.next(), 0, 0, 0.85 ) } );
		const y1 = y0 + H;
		if ( cap === 'tile' ) this.hip( w, d, y1, 2.2, { color: capColor || lin( 0xa4583c ) } );
		else {

			for ( const s of [ - 1, 1 ] ) {

				this.solid( 0, y1 + 0.45, s * ( d / 2 - 0.1 ), w, 0.9, 0.2, slab );
				this.solid( s * ( w / 2 - 0.1 ), y1 + 0.45, 0, 0.2, 0.9, d, slab );

			}

			this.solid( - w * 0.2, y1 + 1.4, - d * 0.15, w * 0.24, 2.8, d * 0.35, wall );
			if ( tank ) this.pole( w * 0.22, y1 + 0.4, - d * 0.1, 0.8, 1.5, r.chance( 0.5 ) ? lin( 0x2e3134 ) : lin( 0xb9c2c6 ), { metal: 0.3, segs: 10 } );

		}

		B.pop();
		return { y0, y1 };

	}

	// ---------------------------------------------------------------- street furniture

	// flat ribbon of road from x0 to x1 on graded ground
	road( x0, x1, z, w, y, { color = ASPHALT, line = null } = {} ) {

		for ( let x = x0; x < x1; x += 40 ) {

			const L = Math.min( 40, x1 - x );
			this.solid( x + L / 2, y - 0.05, z, L, 0.2, w, color, { skip: 11, rough: 0.97 } );

		}

		if ( line ) for ( let x = Math.max( x0, - 300 ); x < Math.min( x1, 300 ); x += 9 ) this.solid( x, y + 0.056, z, 4, 0.02, 0.16, line, { skip: 59 } );
		this.roads.push( { points: [ [ x0, z ], [ x1, z ] ], width: w } );

	}

	car( x, z, yaw, { color, kind = 'sedan', y } = {} ) {

		const B = this.B, r = this.rand;
		color = color || r.pick( CARS );
		const [ L, W, body, cab, a, b, c, e ] = {
			sedan: [ 4.5, 1.8, 0.85, 0.58, - 1.75, - 1.15, 0.55, 1.15 ],
			suv: [ 4.6, 1.9, 1.05, 0.72, - 2.2, - 1.95, 0.5, 1.2 ],
			van: [ 4.7, 1.85, 1.0, 1.0, - 2.3, - 2.2, 1.3, 1.95 ],
			kei: [ 3.4, 1.48, 0.95, 0.8, - 1.66, - 1.55, 0.75, 1.3 ],
			pickup: [ 5.3, 1.95, 1.0, 0.75, - 0.6, - 0.35, 0.9, 1.5 ],
		}[ kind ];
		B.pushAt( x, y ?? this.g( x, z ), z, yaw );
		const paint = { rough: 0.25, metal: 0.1 };
		const h = L / 2, side = [ V( - h, 0.3, W / 2 ), V( h, 0.3, W / 2 ), V( h, body * 0.72, W / 2 ), V( h * 0.55, body, W / 2 ), V( - h, body, W / 2 ) ];
		B.part( 'hard', slabPart( side, W, V( 1, 0, 0 ), V( 0, 0, 1 ) ), 0, 0, 0, { tint: color, data: HARD( r.next(), 0, 0.1, 0.25 ) } );
		const glass = [ V( a, body, W * 0.44 ), V( e, body, W * 0.44 ), V( c, body + cab, W * 0.44 ), V( b, body + cab, W * 0.44 ) ];
		B.part( 'hard', slabPart( glass, W * 0.88, V( 1, 0, 0 ), V( 0, 0, 1 ) ), 0, 0, 0, { tint: DARK, data: HARD( r.next(), 0, 0, 0.08 ) } );
		this.solid( ( b + c ) / 2, body + cab, 0, c - b + 0.1, 0.07, W * 0.9, color, paint );
		for ( const k of [ b, ( b + c ) / 2, c ] ) this.solid( k, body + cab / 2, 0, 0.09, cab, W * 0.9, color, paint );
		for ( const sx of [ - 1, 1 ] ) for ( const sz of [ - 1, 1 ] ) this.pole( sx * L * 0.31, 0.33, sz * ( W / 2 - 0.1 ) - 0.11, 0.33, 0.22, [ 0.02, 0.02, 0.02 ], { rx: PI2, capBot: true, segs: 10, rough: 0.9 } );
		this.solid( h, 0.55, 0, 0.06, 0.16, W * 0.9, lin( 0xd8dcdc ), { rough: 0.2 } );
		this.solid( - h, 0.7, 0, 0.06, 0.16, W * 0.9, lin( 0x8e2020 ), { rough: 0.3 } );
		if ( r.chance( 0.3 ) && kind !== 'pickup' ) this.board( 0, body + cab + 0.16, 0, 2.3, r.pick( BOARDS ), { rz: PI2, rx: PI2 } );
		B.pop();

	}

	// surfboard standing on its tail (or laid down through o)
	board( x, y, z, L, tint, o = {} ) {

		const pts = [], W = L > 2.4 ? 0.29 : 0.25;
		for ( let i = 0; i < 12; i ++ ) {

			const t = i / 12 * Math.PI * 2, k = Math.sin( t );
			pts.push( V( Math.cos( t ) * W * ( k > 0 ? 1 - k * k * 0.25 : 1 ), ( k + 1 ) * L / 2 - ( o.rz ? L / 2 : 0 ), 0.03 ) );

		}

		this.B.part( 'hard', slabPart( pts, 0.06, V( 0, 1, 0 ), V( 0, 0, 1 ) ), x, y, z, { ...o, tint, data: HARD( this.rand.next(), 0, 0, 0.25 ) } );

	}

	lamp( x, z, h = 6, { tint = STEEL, arm = 1.3, warm = true } = {} ) {

		const y = this.g( x, z );
		this.pole( x, y - 0.3, z, 0.09, h, tint, { top: 0.05, metal: 0.4 } );
		if ( arm ) this.rod( [ x, y + h - 0.35, z ], [ x, y + h - 0.05, z + arm ], 0.04, tint );
		this.solid( x, y + h - 0.08, z + arm, 0.24, 0.1, 0.6, tint );

	}

	// timber utility poles carrying three wires
	wires( x0, x1, step, z, h = 9 ) {

		const col = lin( 0x6b5a48 );
		let last = null;
		for ( let x = x0; x <= x1; x += step ) {

			const y = this.g( x, z ) + h;
			this.pole( x, y - h - 0.5, z, 0.16, h + 0.5, col, { top: 0.11, rough: 0.95 } );
			this.solid( x, y - 0.7, z, 0.12, 0.14, 2.2, col );
			if ( last ) for ( const o of [ - 1, 0, 1 ] ) {

				const pts = [];
				for ( let i = 0; i <= 6; i ++ ) pts.push( V( lerp( last[ 0 ], x, i / 6 ), lerp( last[ 1 ], y, i / 6 ) - 0.6 - Math.sin( i / 6 * Math.PI ) * 0.7, z + o ) );
				this.B.tube( 'hard', pts, 0.018, { radial: 3, tint: DARK, data: HARD( 0.3, 0, 0, 0.8 ) } );

			}

			last = [ x, y ];

		}

	}

	// slatted sand fence wandering along the dune foot
	sandFence( x0, x1, z ) {

		const col = lin( 0x8d7a62 );
		let p = null;
		for ( let x = x0; x <= x1; x += 0.34 ) {

			const zz = z + Math.sin( x * 0.16 ) * 0.9, y = this.g( x, zz );
			this.wood( x, y + 0.5, zz, 0.07, 1.15 + this.rand.range( - 0.08, 0.08 ), 0.02, col, { grain: 1, paint: 0, rz: this.rand.range( - 0.06, 0.06 ), skip: 12 } );
			if ( ! p || x - p[ 0 ] > 2.7 ) {

				if ( p ) for ( const h of [ 0.3, 0.85 ] ) this.rod( [ p[ 0 ], p[ 1 ] + h, p[ 2 ] ], [ x, y + h, zz ], 0.012, STEEL );
				p = [ x, y, zz ];

			}

		}

	}

	parasol( x, z, tint, { thatch = false, beds = true } = {} ) {

		const y = this.g( x, z ), r = this.rand;
		this.pole( x, y - 0.3, z, 0.035, 2.6, thatch ? lin( 0x8a6f4d ) : WHITE, { segs: 5 } );
		if ( thatch ) this.B.cyl( 'thatch', x, y + 1.95, z, 0.06, 1.5, 0.75, { segs: 9, data: [ r.next(), 0.35, 0, 0 ] } );
		else this.B.cyl( 'hard', x, y + 2.0, z, 0.03, 1.35, 0.5, { segs: 8, capBot: true, tint, data: HARD( r.next(), 0, 0, 0.9 ) } );
		if ( beds ) for ( const s of [ - 1, 1 ] ) {

			this.solid( x + s * 0.8, y + 0.3, z + 0.2, 0.62, 0.09, 1.3, WHITE );
			this.solid( x + s * 0.8, y + 0.55, z - 0.7, 0.62, 0.08, 0.75, WHITE, { rx: 0.75 } );
			for ( const e of [ - 0.5, 0.6 ] ) this.solid( x + s * 0.8, y + 0.1, z + e, 0.55, 0.4, 0.06, STEEL );

		}

	}

	// lifeguard tower: hut on posts with a ramp and a deck round it
	tower( x, z, { wall = lin( 0xd9b23f ), roof = lin( 0x9aa0a2 ), trim = WHITE, h = 1.9 } = {} ) {

		const B = this.B, y = this.g( x, z ) + h;
		B.pushAt( x, 0, z );
		for ( const sx of [ - 1, 1 ] ) for ( const sz of [ - 1, 1 ] ) this.solid( sx * 1.5, y - h / 2 - 0.3, sz * 1.5, 0.18, h + 0.6, 0.18, trim );
		this.wood( 0, y, 0, 3.8, 0.16, 3.8, lin( 0xa39a8b ), { grain: 0, paint: 0.3 } );
		this.wood( 0, y + 1.3, - 0.4, 2.5, 2.4, 2.4, wall, { grain: 0, pattern: 2 } );
		this.win( 0, y + 1.6, 0.8, 1.9, 1.1, { frame: trim, bars: 2 } );
		for ( const s of [ - 1, 1 ] ) this.win( s * 1.25, y + 1.6, - 0.4, 1.4, 1, { frame: trim, ry: s * PI2 } );
		this.solid( 0, y + 2.62, - 0.1, 3.6, 0.14, 3.5, roof, { rx: 0.05 } );
		this.rail( - 1.9, 1.9, y, 1.88, { tint: trim, gap: 0.5 } );
		for ( const s of [ - 1, 1 ] ) for ( const q of [ 0.5, 1 ] ) this.solid( s * 1.88, y + q, 0, 0.07, 0.07, 3.8, trim );
		B.beam( 'wood', [ 2.6, y, - 1.4 ], [ 6.2, y - h - 0.1, - 1.4 ], 1, 0.1, { tint: trim, data: WOOD( 0.4, 0.6, 0.4, 0 ) } );
		this.pole( - 1.7, y, - 1.7, 0.04, 4.6, WHITE );
		B.pop();
		this.solid( x - 1.1, y + 4.2, z - 1.7, 1.2, 0.7, 0.03, lin( 0xd8b02c ) );

	}

	// four-legged concrete wave breaker
	tetrapod( x, y, z, s ) {

		const B = this.B, r = this.rand, tint = lin( 0x9c988c );
		B.pushAt( x, y, z, r.range( 0, 6 ), r.range( - 0.5, 0.5 ), r.range( - 0.5, 0.5 ) );
		const o = { segs: 8, tint, data: HARD( r.next(), 0, 0, 0.92 ) };
		this.B.cyl( 'hard', 0, 0, 0, 0.3 * s, 0.46 * s, 1.15 * s, o );
		for ( let k = 0; k < 3; k ++ ) this.B.cyl( 'hard', 0, 0, 0, 0.3 * s, 0.46 * s, 1.15 * s, { ...o, ry: k * 2.094, rx: 1.91 } );
		B.pop();

	}

	// twisted-H concrete block armouring a jetty
	dolos( x, y, z, s ) {

		const B = this.B, r = this.rand, o = { tint: lin( 0xa5a196 ), rough: 0.92 };
		B.pushAt( x, y, z, r.range( 0, 6 ), r.range( - 0.8, 0.8 ), r.range( - 0.8, 0.8 ) );
		this.solid( 0, 0, 0, 0.42 * s, 0.42 * s, 1.7 * s, o.tint, o );
		this.solid( 0, 0, 0.82 * s, 1.8 * s, 0.44 * s, 0.44 * s, o.tint, o );
		this.solid( 0, 0, - 0.82 * s, 0.44 * s, 1.8 * s, 0.44 * s, o.tint, o );
		B.pop();

	}

	// blocks piled along the flanks of a jetty of the terrain
	armour( { pts, w }, step, size, kind, off = 0.9 ) {

		const r = this.rand;
		for ( let i = 1; i < pts.length; i ++ ) {

			const [ ax, az ] = pts[ i - 1 ], [ bx, bz ] = pts[ i ], L = Math.hypot( bx - ax, bz - az ), ux = ( bx - ax ) / L, uz = ( bz - az ) / L;
			for ( let s = 0; s < L; s += step ) for ( const e of [ - 1, 1, 0.35 ] ) {

				const o = e * w * off + r.range( - 0.7, 0.7 ), a = s + r.range( - 0.6, 0.6 );
				const x = ax + ux * a - uz * o, z = az + uz * a + ux * o, k = size * r.range( 0.9, 1.15 );
				const y = this.g( x, z );
				if ( z < - 62 ) continue;
				this[ kind ]( x, y + k * 0.35, z, k );

			}

		}

	}

	lattice( x, z, h ) {

		const y = this.g( x, z ) - 0.5, w = ( t ) => lerp( 1.3, 0.55, t ), c = lin( 0x8b8f8c );
		const at = ( i, t ) => [ x + w( t ) * [ - 1, 1, 1, - 1 ][ i % 4 ], y + h * t, z + w( t ) * [ - 1, - 1, 1, 1 ][ i % 4 ] ];
		for ( let i = 0; i < 4; i ++ ) {

			this.rod( at( i, 0 ), at( i, 1 ), 0.08, c );
			for ( let k = 0; k < 5; k ++ ) {

				this.rod( at( i, k / 5 ), at( i + 1, ( k + 1 ) / 5 ), 0.04, c );
				this.rod( at( i, ( k + 1 ) / 5 ), at( i + 1, ( k + 1 ) / 5 ), 0.04, c );

			}

		}

		this.solid( x, y + h, z, 1.8, 0.12, 1.8, c );
		this.pole( x, y + h, z, 0.25, 0.8, WHITE );
		this.solid( x, y + h * 0.7, z + 0.9, 1.5, 1.5, 0.06, lin( 0xb8342b ) );

	}

}

const CURTAINS = [ lin( 0xe8e4da ), lin( 0xd9d3c4 ), lin( 0xb9c4c9 ), lin( 0xefe9dc ) ];
const CARS = [ 0xe8e8e6, 0xe8e8e6, 0xb7babd, 0x8b8f93, 0x2b2d30, 0x17191b, 0x7a1f1f, 0x23406a, 0x5d6b5a ].map( lin );
const BOARDS = [ 0xf4f1e8, 0xf4f1e8, 0xf0d54a, 0x4bb4c4, 0xe9663c, 0xf2a7b4, 0x7cc08a ].map( lin );

// ---------------------------------------------------------------------------
// New Jersey: an unbroken row of shingled beach houses behind an asphalt beach walk, sand fences,
// and the inlet's jetty armoured with concrete dolosse, a light tower at its end

function manasquan( k, spot ) {

	const r = k.rand, h = 3.35;
	k.grade( - END, END, - 260, - 91, h, { fall: 9, sand: 0.25, path: 0.6 } );
	k.road( - 60, END, - 94, 5.2, h + 0.06 );
	k.road( - END, - 128, - 94, 5.2, h + 0.06 );
	k.road( - END, END, - 124, 7, h + 0.06 );
	const walls = [ 0x8f979b, 0x7c8890, 0xa9a294, 0xe9e6dc, 0xc9b891, 0x8b7761, 0xb9c4c8, 0xe3d9a8, 0x9a8a74, 0x6f7f8c, 0xd6d3c8 ].map( lin );
	const roofs = [ 0x66696c, 0x7b7a76, 0x5a5552, 0x81796d ].map( lin );
	const kinds = [ 'front', 'side', 'gambrel', 'front', 'hip', 'side' ];
	let last = null;
	for ( let row = 0; row < 3; row ++ ) for ( let x = - END + row * 5; x < END; ) {

		const w = r.range( 7.5, 11.5 ), cx = x + w / 2;
		x += w + r.range( 1.6, 3.2 );
		if ( cx > - 124 && cx < - 62 ) continue; // the inlet
		const far = row > 0 || Math.abs( cx + 15 ) > 190;
		let wall = r.pick( walls );
		if ( wall === last ) wall = r.pick( walls );
		last = wall;
		const d = r.range( 9, 12 );
		k.house( { x: cx, z: [ - 104, - 137, - 152 ][ row ] - d / 2 + 2, w, d, stories: r.chance( 0.35 ) ? 3 : 2, wall, roof: r.pick( kinds ), roofColor: r.pick( roofs ), decks: row === 0, far, chimney: r.chance( 0.3 ), lift: row ? 0.4 : 0.9 } );
		// low white fence on the walk
		if ( ! far ) k.rail( cx - w / 2 - 0.6, cx + w / 2 + 0.6, h, - 97.6, { h: 0.9, gap: 0.26 } );

	}

	k.sandFence( - 56, 150, - 88.5 );
	for ( let x = - 50; x < 330; x += 38 ) k.lamp( x, - 91.2, 5.2, { arm: 0, tint: lin( 0x3b4340 ) } );
	k.wires( - 300, 400, 42, - 128.5, 9.5 );
	// lifeguard chair and boat
	const gy = k.g( 24, - 74 );
	for ( const s of [ - 1, 1 ] ) for ( const e of [ - 1, 1 ] ) k.B.beam( 'hard', [ 24 + s * 0.95, gy - 0.3, - 74 + e * 0.95 ], [ 24 + s * 0.6, gy + 2.5, - 74 + e * 0.5 ], 0.12, 0.12, { tint: WHITE, data: HARD( 0.3, 0, 0, 0.7 ) } );
	k.solid( 24, gy + 2.5, - 74, 1.5, 0.1, 1.2, WHITE );
	k.solid( 24, gy + 3.05, - 74.55, 1.5, 1, 0.1, WHITE );
	for ( const q of [ 0.8, 1.6 ] ) k.solid( 24, gy + q, - 73.3, 1.6, 0.1, 0.1, WHITE );
	const jetty = spot.terrain.structures[ 0 ];
	k.armour( jetty, 1.7, 1.25, 'dolos' );
	k.lattice( - 64, 20, 10.5 );

}

// ---------------------------------------------------------------------------
// North Shore of Oahu: houses tucked into thick green behind a narrow strip of golden sand,
// a yellow lifeguard tower, the steep green bluff right behind

function pipeline( k ) {

	const r = k.rand;
	k.grade( - 800, 800, - 150, - 92, ( x ) => 4.3 + Math.sin( x / 37 ) * 0.25, { fall: 10, sand: 0 } );
	const walls = [ 0x8a7a66, 0xa89a84, 0xd9d5c8, 0x6f7d72, 0x94725a, 0xc2c6bf, 0x7c6a58 ].map( lin );
	const roofs = [ 0x8a4a3a, 0x6b4a3c, 0x5d625f, 0x7a6b58, 0x56705f ].map( lin );
	const at = [ - 330, - 276, - 226, - 182, - 140, - 104, - 70, - 34, 4, 40, 84, 122, 168, 214, 262, 320 ];
	at.forEach( ( x0, i ) => {

		const x = x0 + r.range( - 5, 5 ), w = r.range( 11, 17 ), d = r.range( 8, 11 ), two = i % 3 !== 1;
		k.house( { x, z: - 104 - r.range( 0, 7 ), yaw: r.range( - 0.12, 0.12 ), w, d, stories: two ? 2 : 1, wall: r.pick( walls ), trim: i % 2 ? WHITE : lin( 0x5c4a3a ), roof: i % 2 ? 'hip' : 'side', rise: 2.4, roofColor: r.pick( roofs ), tile: true, decks: true, pattern: 2, far: Math.abs( x ) > 230 } );

	} );
	k.tower( 22, - 77 );
	// beach naupaka hedge, coconut palms and ironwoods in front of and between the houses
	for ( let x = - 460; x < 460; x += 1.7 ) {

		const z = - 88 + Math.sin( x * 0.11 ) * 1.8;
		if ( Math.abs( x - 22 ) > 5 ) k.plant( 'shrubs', x + r.range( - 0.5, 0.5 ), z + r.range( - 1.4, 1.4 ), r.range( 0.7, 1.15 ) );

	}

	for ( let x = - 440; x < 440; x += r.range( 3.5, 9 ) ) k.plant( 'palms', x, - 92 - r.range( 0, 4 ), r.range( 0.75, 1.15 ) );
	for ( let x = - 440; x < 440; x += r.range( 7, 14 ) ) if ( ! k.footprints.some( ( f ) => Math.hypot( f.x - x, f.z + 97 ) < f.r + 1.5 ) ) k.plant( 'trees', x, - 97, r.range( 0.55, 0.8 ) );
	for ( let x = - 440; x < 440; x += 5.5 ) k.plant( 'trees', x + r.range( - 2, 2 ), - 122 - r.range( 0, 14 ), r.range( 0.7, 1.05 ) );

}

// ---------------------------------------------------------------------------
// Jaco: palms along a dark beach, pale condo towers standing over low tiled roofs, jungle hills

function jaco( k ) {

	const r = k.rand;
	k.grade( - 190, 200, - 175, - 90, 3.4, { fall: 12, sand: 0.2 } );
	k.road( - 185, 195, - 131, 7, 3.45 );
	const pale = [ 0xf0ebdf, 0xe9dfc8, 0xf2efe8, 0xdccfb4, 0xe6d3b8 ].map( lin ), tile = lin( 0xa4583c );
	const towers = [
		[ - 118, - 112, 24, 15, 9, 0.12, 'solid' ], [ - 62, - 150, 30, 16, 13, 0.05, 'glass' ], [ 8, - 114, 20, 14, 7, 0, 'bars' ],
		[ 62, - 148, 26, 16, 15, - 0.05, 'glass' ], [ 98, - 149, 26, 16, 14, - 0.05, 'glass' ], [ 142, - 113, 30, 15, 8, - 0.16, 'solid' ],
	];
	for ( const [ x, z, w, d, n, yaw, rail ] of towers ) k.block( { x, z, w, d, stories: n, yaw, wall: r.pick( pale ), rail, fins: rail !== 'glass', cap: n < 9 ? 'tile' : 'flat', depth: 1.7 } );
	const low = [ - 170, - 148, - 92, - 74, - 46, - 28, - 12, 30, 46, 64, 84, 104, 120, 168, 186 ];
	for ( const x of low ) k.house( { x, z: - 104 - r.range( 0, 8 ), yaw: r.range( - 0.1, 0.1 ), w: r.range( 10, 15 ), d: r.range( 7, 9 ), stories: r.chance( 0.4 ) ? 2 : 1, wall: r.pick( [ ...pale, lin( 0xd98b5a ), lin( 0xe2b860 ) ] ), trim: lin( 0x7a5a42 ), roof: r.chance( 0.5 ) ? 'hip' : 'side', rise: 2, roofColor: tile, tile: true, pattern: 0, lift: 0.25, decks: r.chance( 0.5 ) } );
	for ( let x = - 185; x < 190; x += r.range( 3, 8 ) ) k.plant( 'palms', x, - 87 - r.range( 0, 6 ), r.range( 0.85, 1.25 ) );
	for ( let x = - 180; x < 190; x += r.range( 12, 24 ) ) if ( ! k.footprints.some( ( f ) => Math.hypot( f.x - x, f.z + 94 ) < f.r + 2 ) ) k.plant( 'trees', x, - 94, r.range( 0.5, 0.7 ) );
	for ( let i = 0; i < 9; i ++ ) k.board( - 6 + i * 0.75, k.g( - 6 + i * 0.75, - 82 ) - 0.1, - 82, i % 3 ? 2.1 : 2.7, r.pick( BOARDS ), { rx: - 0.12 } );
	for ( const x of [ - 2, 3, 30, 36 ] ) k.parasol( x, - 76, lin( 0xc94f38 ) );

}

// ---------------------------------------------------------------------------
// Tsurigasaki: the torii gate at the top of a dark beach, car park, board-shaped monument, sea
// wall, tetrapods round the breakwaters, low wooded hills

function shidashita( k, spot ) {

	const r = k.rand, h = 3.9;
	k.grade( - 160, 186, - 128, - 86, h, { fall: 5, sand: 0, path: 0.9 } );
	// sea wall with a sloping face
	for ( const [ a, b ] of [ [ - 146, - 14 ], [ 2, 172 ] ] ) {

		k.solid( ( a + b ) / 2, h - 1, - 85, b - a, 3.2, 0.6, CONCRETE );
		k.solid( ( a + b ) / 2, h - 1.35, - 83.6, b - a, 0.3, 3.4, CONCRETE, { rx: 0.52 } );

	}

	for ( let i = 0; i < 7; i ++ ) k.solid( - 6, h - 0.15 - i * 0.27, - 84.5 + i * 0.55, 15.5, 0.3, 0.6, CONCRETE );
	// car park
	for ( let x = - 140; x < 180; x += 20 ) k.solid( x + 10, h - 0.05, - 99, 20, 0.2, 19, lin( 0x77756f ), { skip: 11 } );
	k.foot( 20, - 99, 12 );
	k.roads.push( { points: [ [ - 150, - 99 ], [ 180, - 99 ] ], width: 24 } );
	for ( const z of [ - 92.5, - 105.5 ] ) for ( let x = - 60; x < 130; x += 2.9 ) {

		if ( z > - 95 && Math.abs( x + 6 ) < 9 ) continue;
		if ( r.chance( 0.24 ) ) continue;
		k.car( x, z, PI2 * ( z > - 95 ? - 1 : 1 ) + r.range( - 0.03, 0.03 ), { kind: r.pick( [ 'kei', 'van', 'van', 'suv', 'kei', 'sedan' ] ), y: h + 0.05 } );

	}

	torii( k, - 6, - 79.5 );
	// surfboard-shaped monument
	k.solid( - 24, h + 0.3, - 88.6, 4.2, 0.6, 2, lin( 0x8b8a86 ) );
	k.board( - 24, h + 0.5, - 88.6, 3.4, lin( 0xdcdcd8 ), { sx: 2.3, sz: 5 } );
	k.solid( - 21, h + 1, - 88.6, 1.5, 0.9, 0.4, lin( 0x4c4f52 ) );
	// toilet / shower building and a few low houses, utility poles
	k.house( { x: 46, z: - 117, w: 13, d: 6, stories: 1, wall: lin( 0xdedad0 ), roof: 'side', rise: 1.5, roofColor: lin( 0x4c5258 ), tile: true, decks: false, pattern: 0, lift: 0.15 } );
	for ( const [ x, z ] of [ [ - 120, - 122 ], [ - 96, - 126 ], [ - 64, - 124 ], [ 84, - 125 ], [ 112, - 122 ], [ 146, - 126 ] ] ) k.house( { x, z, w: r.range( 9, 12 ), d: 8, stories: r.chance( 0.6 ) ? 2 : 1, wall: r.pick( [ 0xe4e0d4, 0xc9c2b2, 0xb7b0a2, 0x8a8378 ].map( lin ) ), trim: lin( 0x6b665e ), roof: r.chance( 0.5 ) ? 'hip' : 'side', rise: 2.1, roofColor: r.pick( [ 0x3d444c, 0x55595c, 0x49545e ].map( lin ) ), tile: true, decks: false, pattern: 0, lift: 0.35 } );
	k.wires( - 150, 180, 33, - 112, 9 );
	for ( let i = 0; i < 6; i ++ ) k.board( 12 + i * 0.8, h - 0.05, - 86.2, 1.9, r.pick( BOARDS ), { rx: - 0.1 } );
	for ( const s of spot.terrain.structures ) k.armour( s, 2.3, 1.55, 'tetrapod', 1.1 );
	for ( let x = - 158; x < 186; x += r.range( 4, 8 ) ) k.plant( 'trees', x, - 134 - r.range( 0, 8 ), r.range( 0.4, 0.62 ) );

}

function torii( k, x, z ) {

	const y = k.g( x, z ), c = lin( 0xcfc4ae ), B = k.B, H = 6.6, half = 2.7;
	const data = () => WOOD( k.rand.next(), 0.55, 0.35, 0 );
	B.pushAt( x, 0, z );
	for ( const s of [ - 1, 1 ] ) {

		B.beam( 'wood', [ s * ( half + 0.22 ), y - 0.6, 0 ], [ s * half, y + H - 0.7, 0 ], 0.52, 0.52, { tint: c, data: data() } );
		k.solid( s * ( half + 0.2 ), y + 0.2, 0, 0.95, 0.9, 0.95, CONCRETE );

	}

	B.box( 'wood', 0, y + H * 0.72, 0, half * 2 + 1.7, 0.42, 0.3, { grain: 0, tint: c, data: data() } );
	B.box( 'wood', 0, y + H * 0.81, 0, 0.5, 0.8, 0.22, { grain: 1, tint: c, data: data() } );
	// the two top beams sweep up at their ends
	const top = [ - 4.5, - 3, - 1.5, 0, 1.5, 3, 4.5 ], lift = ( q ) => y + H - 0.55 + Math.pow( Math.abs( q ) / 4.5, 2.4 ) * 0.45;
	for ( let i = 1; i < top.length; i ++ ) {

		const a = top[ i - 1 ], b = top[ i ];
		B.beam( 'wood', [ a * 0.95, lift( a ), 0 ], [ b * 0.95, lift( b ), 0 ], 0.44, 0.34, { extend: 0.04, tint: c, data: data() } );
		B.beam( 'wood', [ a, lift( a ) + 0.33, 0 ], [ b, lift( b ) + 0.33, 0 ], 0.66, 0.3, { extend: 0.04, tint: c, data: data() } );

	}

	// twisted straw rope with paper streamers
	const pts = [];
	for ( let i = 0; i <= 10; i ++ ) pts.push( V( lerp( - half, half, i / 10 ), y + H * 0.66 - Math.sin( i / 10 * Math.PI ) * 0.55, 0.3 ) );
	B.tube( 'rope', pts, 0.13, { radial: 7, tint: lin( 0xcdb37a ), data: [ 0.4, 0, 0, 0 ] } );
	for ( const i of [ 2, 4, 6, 8 ] ) k.solid( pts[ i ].x, pts[ i ].y - 0.5, 0.32, 0.2, 0.75, 0.02, WHITE );
	B.pop();

}

// ---------------------------------------------------------------------------
// Houhai: a fishing village grown into a pile of white guesthouses right on the sand, parasols,
// boards and beach bars, round granite boulders, a green headland beside it

function houhai( k ) {

	const r = k.rand;
	k.grade( - 60, 205, - 165, - 92, 3.2, { fall: 9, sand: 0.5, path: 0.7 } );
	const white = [ 0xf4f2ec, 0xf4f2ec, 0xe6e7e4, 0xd6dadb, 0xefe6d4, 0xc9d6da ].map( lin );
	const shops = [ 0x2f7f93, 0xd98a3a, 0xc8503f, 0x3f8f6a, 0xf0e6cc ].map( lin );
	for ( let row = 0; row < 4; row ++ ) for ( let x = - 52 + row * 3; x < 198; ) {

		const w = r.range( 8, 14 ), d = r.range( 9, 12 );
		k.block( { x: x + w / 2, z: - 103 - row * 15 - d / 2 + r.range( - 1.5, 1.5 ), w, d, stories: Math.round( r.range( 2.6, 5.4 ) ) + ( row > 1 ? 1 : 0 ), sh: 3.1, wall: r.pick( white ), rail: r.pick( [ 'glass', 'solid', 'bars' ] ), railColor: r.pick( [ WHITE, lin( 0x6a7378 ), lin( 0x8a6a4a ) ] ), fins: r.chance( 0.3 ), shop: row ? null : r.pick( shops ), far: row > 0, depth: 1.3 } );
		x += w + r.range( 0.5, 1.8 );

	}

	// terraces of the beach bars
	for ( let x = - 46; x < 190; x += r.range( 17, 26 ) ) {

		const y = 3.3;
		k.wood( x, y, - 92.5, 11, 0.25, 7, lin( 0x9b8266 ), { grain: 0, paint: 0.2 } );
		k.B.box( 'thatch', x, y + 3.1, - 93.5, 9, 0.3, 4.5, { rx: 0.14, data: [ r.next(), 0.4, 0, 0 ] } );
		for ( const a of [ - 4.2, 4.2 ] ) for ( const b of [ - 95.4, - 91.5 ] ) k.pole( x + a, y, b, 0.08, 3, lin( 0x7c6248 ) );
		for ( let i = 0; i < 4; i ++ ) k.solid( x - 3.5 + i * 2.3, y + 0.55, - 90.6, 1, 0.8, 1, WHITE );

	}

	const shade = [ 0xf3efe4, 0x3c8fa6, 0xe3a23c, 0xcf5340 ].map( lin );
	for ( let x = - 50; x < 170; x += 5.4 ) for ( const z of [ - 74, - 79.5 ] ) if ( r.chance( 0.8 ) ) k.parasol( x + r.range( - 0.5, 0.5 ), z, shade[ Math.floor( ( x + 50 ) / 44 ) % 4 ], { thatch: x > 60 && x < 100 } );
	for ( const x0 of [ - 34, 20, 74 ] ) for ( let i = 0; i < 12; i ++ ) k.board( x0 + i * 0.72, k.g( x0 + i * 0.72, - 86 ) - 0.1, - 86, i % 2 ? 2.7 : 2.3, r.pick( BOARDS ), { rx: - 0.14 } );
	for ( let x = - 190; x < 195; x += r.range( 5, 13 ) ) k.plant( 'palms', x, - 87 - r.range( 0, 4 ), r.range( 0.75, 1.1 ) );

}

// ---------------------------------------------------------------------------
// Malibu: the long timber pier with its white, blue-roofed buildings, the coast highway with parked
// cars, a low row of buildings, dry chaparral hills

function malibu( k ) {

	const r = k.rand, h = 4.1, px = 128;
	k.grade( - 820, 820, - 150, - 93, h, { fall: 9, sand: 0, path: 0.55 } );
	k.road( - 820, 820, - 104, 13, h + 0.06, { line: lin( 0xd9b23a ) } );
	// cars parked along the beach side and driving by
	for ( let x = - 210; x < 300; x += 6.1 ) if ( r.chance( 0.78 ) ) k.car( x, - 98.9, r.chance( 0.5 ) ? 0 : Math.PI, { kind: r.pick( [ 'suv', 'sedan', 'van', 'pickup', 'suv' ] ), y: h + 0.1 } );
	for ( let x = - 260; x < 320; x += r.range( 18, 46 ) ) k.car( x, r.chance( 0.5 ) ? - 102.4 : - 107, x % 2 > 1 ? 0 : Math.PI, { kind: r.pick( [ 'suv', 'sedan', 'pickup' ] ), y: h + 0.1 } );
	const walls = [ 0xefece2, 0xd9cdb4, 0xc7b79a, 0xe7e1d2, 0x9fa9a6, 0xb98d68 ].map( lin );
	for ( let x = - 330; x < 420; ) {

		const w = r.range( 13, 24 ), d = r.range( 9, 13 );
		const tile = r.chance( 0.4 );
		k.house( { x: x + w / 2, z: - 122 - d / 2, w, d, stories: r.chance( 0.45 ) ? 2 : 1, wall: r.pick( walls ), roof: tile ? 'hip' : r.pick( [ 'flat', 'flat', 'side' ] ), rise: 2, roofColor: tile ? lin( 0xa25f43 ) : lin( 0x6c6a64 ), tile, decks: false, pattern: 0, lift: 0.2, far: Math.abs( x ) > 260 } );
		x += w + r.range( 5, 20 );

	}

	k.wires( - 400, 480, 44, - 113, 10 );
	k.tower( - 46, - 76, { wall: lin( 0x8fb4c6 ), roof: lin( 0x6f8894 ) } );
	// rip-rap below the highway: cobbles are strewn over the point by the terrain
	pier( k, px );
	// Adamson house: white walls, red tiles, palms and big trees around the lagoon point
	k.house( { x: - 104, z: - 88, yaw: 0.25, w: 17, d: 10, stories: 2, wall: lin( 0xf0ece0 ), trim: lin( 0x6b4a36 ), roof: 'side', rise: 2.3, roofColor: lin( 0xa4583c ), tile: true, decks: false, pattern: 0 } );
	for ( const [ x, z, s ] of [ [ - 120, - 82, 1.3 ], [ - 116, - 90, 1.5 ], [ - 90, - 84, 1.35 ], [ - 86, - 91, 1.2 ], [ - 128, - 90, 1.25 ], [ 104, - 92, 1.3 ], [ 152, - 92, 1.4 ], [ 158, - 91, 1.2 ] ] ) k.plant( 'palms', x, z, s );
	for ( const [ x, z, s ] of [ [ - 134, - 84, 0.8 ], [ - 142, - 89, 0.9 ], [ - 78, - 90, 0.6 ], [ - 150, - 84, 0.7 ], [ - 160, - 90, 0.85 ] ] ) k.plant( 'trees', x, z, s );
	for ( let x = - 190; x < 260; x += r.range( 2, 7 ) ) if ( Math.abs( x - px ) > 9 && Math.abs( x + 104 ) > 12 ) k.plant( 'shrubs', x, - 90.5 + r.range( - 1.2, 1.2 ), r.range( 0.35, 0.7 ) );
	// chaparral: scrub in drifts over the lower hills
	for ( let i = 0; i < 1500; i ++ ) {

		const x = r.range( - 420, 480 ), z = - r.range( 150, 400 );
		if ( Math.sin( x * 0.031 + z * 0.017 ) + Math.sin( x * 0.083 - z * 0.061 ) * 0.7 + r.range( - 0.6, 0.6 ) > - 0.1 ) k.plant( 'trees', x, z, r.range( 0.3, 0.62 ), 0.5 );

	}

	for ( let x = - 400; x < 480; x += r.range( 11, 26 ) ) k.plant( 'trees', x, - 143 - r.range( 0, 8 ), r.range( 0.5, 0.95 ) );

}

function pier( k, px ) {

	const r = k.rand, y = 5.0, w = 7.5, z0 = - 94, z1 = 122, old = lin( 0x8a7a67 ), blue = lin( 0x6f93a8 );
	for ( let z = z0; z < z1; z += 9 ) k.B.box( 'wood', px, y - 0.1, z + 4.5, w, 0.2, 9, { grain: 0, tint: lin( 0xa49684 ), data: WOOD( r.next(), 0.7, 0, 5 ) } );
	for ( let z = z0 + 8; z <= z1; z += 6 ) {

		k.wood( px, y - 0.4, z, w + 0.6, 0.4, 0.35, old, { grain: 0, paint: 0 } );
		const b = k.g( px, z ) - 1;
		for ( const o of [ - 3.3, - 1.1, 1.1, 3.3 ] ) k.B.rod( 'wood', [ px + o * 1.08, b, z ], [ px + o, y - 0.5, z ], 0.19, 0.16, { segs: 7, data: WOOD( r.next(), 0.85 ) } );
		k.B.beam( 'wood', [ px - 3.3, y - 0.7, z ], [ px + 3.3, 1.2, z ], 0.1, 0.22, { data: WOOD( r.next(), 0.85 ) } );
		k.B.beam( 'wood', [ px + 3.3, y - 0.7, z ], [ px - 3.3, 1.2, z ], 0.1, 0.22, { data: WOOD( r.next(), 0.85 ) } );

	}

	for ( const s of [ - 1, 1 ] ) k.wood( px + s * 3.3, y - 0.35, ( z0 + z1 ) / 2, 0.25, 0.35, z1 - z0, old, { grain: 2, paint: 0 } );
	k.B.pushAt( px, 0, 0, PI2 );
	for ( const s of [ - 1, 1 ] ) k.rail( - z1, - z0, y, s * w / 2, { gap: 0.9, h: 1.1 } );
	k.B.pop();
	k.solid( px, y, z1 + 4.5, 15, 0.2, 9.5, lin( 0x9c8e7c ) );
	for ( let a = - 7; a <= 7; a += 3.5 ) for ( const b of [ 0.5, 4.5, 8.5 ] ) k.B.rod( 'wood', [ px + a, k.g( px, z1 + b ) - 1, z1 + b ], [ px + a, y, z1 + b ], 0.2, 0.17, { data: WOOD( r.next(), 0.85 ) } );
	for ( let z = z0 + 14; z < z1 - 6; z += 20 ) {

		k.pole( px + 3.5, y, z, 0.07, 4.2, WHITE );
		k.solid( px + 3.2, y + 4.2, z, 0.9, 0.12, 0.25, WHITE );

	}

	// pairs of white buildings at the gate and out at the end
	const shed = ( x, z, bw, bd, n ) => {

		const H = n * 3;
		k.B.pushAt( x, 0, z );
		k.wood( 0, y + H / 2, 0, bw, H, bd, WHITE, { grain: 0, pattern: 1 } );
		for ( let i = 0; i < n; i ++ ) {

			for ( let q = 0; q < 2; q ++ ) k.win( ( q - 0.5 ) * bw * 0.5, y + i * 3 + 1.6, bd / 2, 1.3, 1.5, { frame: blue } );
			for ( const s of [ - 1, 1 ] ) for ( let q = 0; q < Math.round( bd / 3 ); q ++ ) k.win( s * bw / 2, y + i * 3 + 1.6, ( ( q + 0.5 ) / Math.round( bd / 3 ) - 0.5 ) * bd, 1.3, 1.5, { frame: blue, ry: s * PI2 } );

		}

		k.hip( bw, bd, y + H, 2, { color: blue } );
		k.B.pop();

	};

	for ( const s of [ - 1, 1 ] ) {

		k.solid( px + s * 7, ( y + 1 ) / 2, - 84, 7.5, y - 1, 12, CONCRETE );
		shed( px + s * 7, - 84, 7, 11, 2 );
		shed( px + s * 4.6, z1 + 4, 4.6, 7, s > 0 ? 2 : 1 );

	}

	k.solid( px, y + 5.2, - 89, 7.2, 1.3, 0.25, WHITE );

}

// ---------------------------------------------------------------------------
// Black's: nothing but the cliffs, and a few houses and pines far up on the rim

function blacks( k ) {

	const r = k.rand;
	const rim = ( x ) => {

		for ( let z = - 105; z > - 230; z -= 2 ) if ( k.g( x, z ) - k.g( x, z - 9 ) > - 1.6 && k.g( x, z ) > 62 ) return z - 9;
		return null;

	};

	for ( let x = - 330; x < 330; x += r.range( 42, 70 ) ) {

		const z = rim( x );
		if ( z !== null ) k.house( { x, z: z - 9, w: r.range( 16, 24 ), d: 10, stories: 1, wall: r.pick( [ 0xe8e2d4, 0xcdbfa6, 0xb9b4a8 ].map( lin ) ), roof: 'flat', decks: false, pattern: 0, lift: 0.3 } );

	}

	for ( let x = - 380; x < 380; x += r.range( 9, 24 ) ) {

		const z = rim( x );
		if ( z !== null ) k.plant( 'trees', x, z + r.range( - 3, 4 ), r.range( 0.4, 0.65 ) );

	}

	for ( let x = - 420; x < 420; x += r.range( 1.5, 4 ) ) k.plant( 'shrubs', x, - 84 - r.range( 0, 15 ), r.range( 0.35, 0.75 ) );

}

const SHORES = { manasquan, pipeline, jaco, shidashita, houhai, malibu, blacks };

// builds the shore of a spot into the builder; returns what the plants have to keep clear of
export function buildShore( ctx, spot ) {

	const k = new Kit( ctx );
	SHORES[ spot.id ]( k, spot );
	ctx.terrain.buildMinMax();
	return k;

}
