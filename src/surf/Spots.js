// The surf spots. Each one is inspired by a real break (videos and public descriptions, not a depth
// survey): its own coast, seabed, sand banks, swell, water, light and plants. The terrain is built
// once at start-up, so another spot means loading the page again with ?spot=<id>.
//
// Directions: the surfer faces the beach (-z); +x is their right. A right-hander peels toward +x.

export const SPOT_X = - 20; // where the surfer starts, along the beach

const DEFAULTS = {
	terrain: {},
	palms: 1, trees: 1, // share of the plants kept (surf/Shores.js adds some of its own)
	sand: [ 1, 1, 1 ], rock: [ 1, 1, 1 ], // tint
	absorption: [ 0.42, 0.075, 0.035 ], scattering: [ 0.012, 0.018, 0.024 ], turbidity: 0.16,
	time: 17.7, azimuth: 60, haze: 1.5, clouds: 0.45, warmth: 0.045,
	dry: 0, // 1: straw-coloured grass and olive scrub
	coral: null, // where coral grows on the seabed: { x0, x1, z0, z1 } (m)
	lip: false, // draw the sheet of water thrown clear of the face
	wave: {},
};

const WAVE = {
	amplitude: 1.05, period: 10.5, variation: 0.35,
	peakX: - 24, // the top of the bank; the surfer waits on the shoulder beside it, on the side that peels
	bankLength: 110, bankMeander: 0.1, bankRight: 0.5, bankHeight: 0.36, bankDepth: 0.62,
	hollow: 0.55, faceWidth: 1, tilt: 0,
};

// a line of hills parallel to the coast: crest at z, about h high, w wide, the far right end at hEnd
const range = ( z, h, w, seed, hEnd = h ) => {

	const pts = [];
	for ( let x = - 1000; x <= 1000; x += 125 ) {

		const a = Math.sin( x * 0.011 + seed ), b = Math.sin( x * 0.027 + seed * 2.3 ), e = Math.max( 0, x - 300 ) / 700;
		pts.push( [ x, z + b * 22, ( h + ( hEnd - h ) * Math.min( 1, e * 1.6 ) ) * ( 1 + a * 0.16 + b * 0.1 ), w ] );

	}

	return [ pts ];

};

export const SPOTS = [
	{
		id: 'manasquan', name: 'Manasquan', region: 'New Jersey, USA', level: 'Intermediate', shape: 'Right · off a jetty',
		note: 'A sandbar built up beside a stone jetty; waves start at the rocks and run right, steep and fast',
		terrain: {
			straight: true, massif: 0, inland: 0.1, reef: false, seagrass: 0, rubble: 0, plugs: false,
			depths: [ [ 0, 0 ], [ 30, 1.4 ], [ 70, 3.4 ], [ 120, 6.8 ], [ 260, 14 ], [ 700, 40 ] ],
			structures: [ { pts: [ [ - 66, - 88 ], [ - 64, 26 ] ], w: 4.5, top: 1.3 } ],
		},
		palms: 0, trees: 0, sand: [ 0.93, 0.9, 0.87 ],
		absorption: [ 0.62, 0.27, 0.3 ], scattering: [ 0.014, 0.022, 0.017 ], turbidity: 0.2,
		time: 7.2, azimuth: - 62, haze: 1.8, warmth: 0.01,
		takeOff: [ 12, 1 ],
		wave: { amplitude: 1.1, period: 9.5, peakX: - 50, bankLength: 108, bankMeander: 0.03, bankRight: 0.85, bankHeight: 0.44, bankDepth: 0.68, hollow: 0.75, faceWidth: 0.95, tilt: 0.003 },
	},
	{
		id: 'pipeline', name: 'Pipeline', region: 'Hawaii, USA', level: 'Expert', shape: 'Left · hollow reef break',
		note: 'Deep-water swell hits a shallow reef: tall, hollow waves that barrel to the left',
		terrain: {
			straight: true, massif: 1, ridges: range( - 262, 92, 205, 21, 150 ), reef: false, shelf: 84, seagrass: 0, rubble: 0, plugs: false,
			depths: [ [ 0, 0 ], [ 30, 1.4 ], [ 66, 2.3 ], [ 100, 5.6 ], [ 140, 10 ], [ 260, 20 ], [ 700, 52 ] ],
		},
		sand: [ 1.02, 0.97, 0.88 ],
		absorption: [ 0.3, 0.055, 0.024 ], scattering: [ 0.006, 0.018, 0.028 ], turbidity: 0.09,
		time: 15.6, azimuth: 40, haze: 0.8, warmth: 0.01, lip: true,
		coral: { x0: - 130, x1: 110, z0: - 30, z1: 125 },
		takeOff: [ - 8, - 5 ], // the reef makes it stand up all at once, further in
		wave: { amplitude: 1.5, period: 12.5, peakX: 10, bankLength: 122, bankMeander: 0.03, bankRight: 0.14, bankHeight: 0.44, bankDepth: 0.64, hollow: 0.95, faceWidth: 0.88, tilt: - 0.002 },
	},
	{
		id: 'jaco', name: 'Jacó', region: 'Costa Rica', level: 'Easy', shape: 'Both ways · sand bottom',
		note: 'Several small, soft peaks along a dark sand beach, good in both directions',
		terrain: {
			massif: 0.6, reef: false, seagrass: 0, rubble: 0, plugs: false,
			depths: [ [ 0, 0 ], [ 70, 2.9 ], [ 140, 6 ], [ 260, 12 ], [ 700, 40 ] ],
		},
		sand: [ 0.2, 0.18, 0.165 ],
		absorption: [ 0.46, 0.2, 0.27 ], scattering: [ 0.028, 0.034, 0.024 ], turbidity: 0.3,
		time: 17.4, warmth: 0.05,
		wave: { amplitude: 0.85, period: 9.5, peakX: - 35, bankLength: 112, bankMeander: 0.16, bankHeight: 0.34, bankDepth: 0.56, hollow: 0.3, faceWidth: 1.15 },
	},
	{
		id: 'shidashita', name: 'Shidashita', region: 'Chiba, Japan', level: 'Intermediate', shape: 'Both ways · sand bottom',
		note: 'The Tokyo Olympics surf venue: dark sand, breakwaters, many peaks that stand up quickly',
		terrain: {
			straight: true, massif: 1, inland: 0.15, ridges: [ ...range( - 300, 20, 110, 3 ), [ [ 200, - 170, 24, 90 ], [ 300, - 140, 44, 120 ], [ 430, - 150, 50, 130 ], [ 640, - 190, 36, 130 ] ] ], reef: false, seagrass: 0, rubble: 0, plugs: false,
			depths: [ [ 0, 0 ], [ 70, 3.3 ], [ 130, 7 ], [ 260, 13 ], [ 700, 38 ] ],
			structures: [
				{ pts: [ [ - 150, - 92 ], [ - 147, 34 ], [ - 112, 62 ] ], w: 6, top: 1.8 },
				{ pts: [ [ 176, - 92 ], [ 174, 52 ] ], w: 6, top: 1.7 },
			],
		},
		palms: 0, trees: 0.45, sand: [ 0.2, 0.185, 0.175 ],
		absorption: [ 0.42, 0.17, 0.29 ], scattering: [ 0.034, 0.044, 0.026 ], turbidity: 0.3,
		time: 9.2, azimuth: - 40, haze: 0.8, warmth: 0,
		takeOff: [ 9, 0 ],
		wave: { amplitude: 1.12, period: 9.5, peakX: - 37, bankLength: 112, bankMeander: 0.14, bankHeight: 0.38, bankDepth: 0.62, hollow: 0.65 },
	},
	{
		id: 'houhai', name: 'Houhai', region: 'Sanya, China', level: 'Beginner', shape: 'Both ways · sand bottom',
		note: 'A shallow bay between hills with fine white sand; small, gentle waves for learning to pop up',
		terrain: {
			massif: 0.42, reef: false, seagrass: 0, rubble: 0, plugs: false,
			depths: [ [ 0, 0 ], [ 80, 2.8 ], [ 160, 6 ], [ 260, 10 ], [ 700, 34 ] ],
		},
		palms: 0.6, sand: [ 1.08, 1.05, 1.0 ],
		absorption: [ 0.42, 0.07, 0.065 ], scattering: [ 0.018, 0.038, 0.034 ], turbidity: 0.17,
		time: 16.2, azimuth: 40, haze: 1, warmth: 0.02,
		wave: { amplitude: 0.68, period: 8.5, peakX: - 38, variation: 0.25, bankLength: 125, bankMeander: 0.1, bankHeight: 0.32, bankDepth: 0.55, hollow: 0.1, faceWidth: 1.3 },
	},
	{
		id: 'malibu', name: 'Malibu', region: 'Los Angeles, USA', level: 'Easy', shape: 'Right · long point break',
		note: 'A cobblestone point beside the pier; one wave peels slowly to the right for a long way',
		terrain: {
			straight: true, massif: 1, ridges: [ ...range( - 330, 78, 210, 5 ), ...range( - 560, 170, 330, 9 ) ], reef: false, seagrass: 0, rubble: 0, plugs: false,
			depths: [ [ 0, 0 ], [ 70, 3.1 ], [ 140, 6.5 ], [ 260, 13 ], [ 700, 42 ] ],
		},
		palms: 0, trees: 0, shrubs: 1, dry: 0.6, sand: [ 0.68, 0.62, 0.54 ], rock: [ 2.2, 1.8, 1.35 ],
		absorption: [ 0.55, 0.22, 0.19 ], scattering: [ 0.016, 0.024, 0.026 ], turbidity: 0.18,
		time: 16.4, azimuth: 50, haze: 2.4, clouds: 0.35, warmth: 0.015,
		wave: { amplitude: 0.9, period: 12.5, variation: 0.2, peakX: - 62, bankLength: 165, bankMeander: 0.02, bankRight: 0.9, bankHeight: 0.44, bankDepth: 0.74, hollow: 0.35, faceWidth: 1.1, tilt: 0.005 },
	},
	{
		id: 'blacks', name: "Black's Beach", region: 'San Diego, USA', level: 'Expert', shape: 'Both ways · big A-frames',
		note: 'An underwater canyon focuses the swell into heavy peaks below tall cliffs',
		terrain: {
			straight: true, massif: 0, inland: 0.5, cliffs: 84, cliffFoot: 44, reef: false, seagrass: 0, rubble: 0, plugs: false,
			depths: [ [ 0, 0 ], [ 50, 2.4 ], [ 100, 5.4 ], [ 160, 10.5 ], [ 260, 22 ], [ 700, 60 ] ],
		},
		palms: 0, trees: 0, shrubs: 0.5, dry: 0.75, sand: [ 0.6, 0.54, 0.46 ], rock: [ 4.1, 3.15, 2.05 ],
		absorption: [ 0.55, 0.17, 0.14 ], scattering: [ 0.01, 0.024, 0.024 ], turbidity: 0.16,
		time: 17.2, azimuth: 55, haze: 2.4, warmth: 0.03,
		takeOff: [ 9, 0 ],
		wave: { amplitude: 1.42, period: 13, peakX: - 43, bankLength: 165, bankMeander: 0.05, bankHeight: 0.44, bankDepth: 0.66, hollow: 0.7 },
	},
].map( ( s ) => ( { ...DEFAULTS, ...s, terrain: { village: false, ...s.terrain }, wave: { ...WAVE, ...s.wave } } ) );

export const spotById = ( id ) => SPOTS.find( ( s ) => s.id === id );

// ?spot=<id>, else the last one surfed, else the gentlest place to start
export function currentSpot( search = globalThis.location?.search || '' ) {

	let last = null;
	try {

		last = localStorage.getItem( 'surf-spot' );

	} catch {}
	return spotById( new URLSearchParams( search ).get( 'spot' ) ) || spotById( last ) || spotById( 'jaco' );

}

export function rememberSpot( spot ) {

	try {

		localStorage.setItem( 'surf-spot', spot.id );

	} catch {}

}

// phase that puts the top of a bank at wave.peakX (see shoreBank in ocean/ShoreWaves.js)
export function bankShift( wave, along = wave.peakX ) {

	return - along / wave.bankLength - Math.sin( along * 0.019 + 0.46 ) * wave.bankMeander;

}

// which way the wave peels at a place along the beach: 1 to the surfer's right, -1 to the left
export function peelSide( spot, along ) {

	const w = spot.wave, g = along / w.bankLength + bankShift( w ) + Math.sin( along * 0.019 + 0.46 ) * w.bankMeander;
	return g - Math.floor( g ) < w.bankRight ? 1 : - 1;

}

export function applyWave( shore, spot ) {

	const w = spot.wave;
	for ( const k of [ 'amplitude', 'period', 'variation', 'bankLength', 'bankMeander', 'bankRight', 'bankHeight', 'bankDepth', 'hollow', 'faceWidth', 'tilt' ] ) shore[ k ].value = w[ k ];
	shore.bankShift.value = bankShift( w );
	shore.turbidity.value = spot.turbidity;

}

// thin out the plants that do not belong here (the tropical island is planted first)
const TROPICAL = [ 'palms', 'youngPalms', 'villagePalms', 'bananas', 'monsteras', 'elephantEars', 'heliconias', 'strelitzias' ];
export function plantsFor( spot, terrain, recs, extra = {} ) {

	const thin = ( list, share ) => {

		if ( ! Array.isArray( list ) || ! list.length ) return list;
		let k = 0;
		const kept = list.filter( ( r ) => {

			k = ( k + 0.6180339887 ) % 1;
			if ( k >= share ) return false;
			const i = Math.floor( r.x - terrain.origin ), j = Math.floor( r.z - terrain.origin );
			return ! ( terrain.struct && terrain.struct[ j * terrain.res + i ] > 60 );

		} );
		// an empty list would leave a plant type without a buffer: bury one out of sight instead
		return kept.length ? kept : [ { ...list[ 0 ], x: 0, y: - 200, z: - 700 } ];

	};

	const out = { ...recs };
	for ( const key of Object.keys( recs ) ) {

		out[ key ] = thin( recs[ key ], TROPICAL.includes( key ) ? spot.palms : ( key === 'shrubs' && spot.shrubs ) || spot.trees );

	}

	// plants set out by the shore: copies of ones that grew elsewhere, moved and scaled
	for ( const key of Object.keys( extra ) ) {

		const from = recs[ key ];
		out[ key ] = [ ...out[ key ], ...extra[ key ].map( ( [ x, z, s, sink = 0 ], i ) => {

			const r = from[ i * 7 % from.length ], k = s / r.s;
			return { ...r, x, z, y: terrain.heightAt( x, z ) - 0.12 - sink * ( r.H * k || 0 ), s, H: r.H * k };

		} ) ];

	}

	return out;

}
