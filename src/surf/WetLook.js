// What makes a surfer look wet and real: a film of water with beads over neoprene and skin, light
// bleeding through skin, and a resin-coated board with wax, weave, scuffs and beads of its own.
import { createPropMaterial, gameModule } from '../game/GameMaterials.js';
import { ShaderModule } from '../engine/gpu/Shader.js';

const wetModule = new ShaderModule( {
	name: 'surfWet',
	deps: [ gameModule ],
	code: /* wgsl */`
// beads of water: height 0..1, faded out where a bead is smaller than a pixel. p in beads
fn wetBeads( p: vec3f, cover: f32 ) -> f32 {
	let px = max( max( length( dpdx( p ) ), length( dpdy( p ) ) ), 1e-5 );
	return smoothstep( cover, cover + 0.22, gpNoise( p ) ) * ( 1.0 - smoothstep( 0.25, 0.7, px ) );
}
// light that enters skin and comes out past the shadow line: reddest where it travels furthest
fn skinBleed( N: vec3f, albedo: vec3f ) -> vec3f {
	let nl = dot( N, frame.sunDir );
	let wrap = max( ( vec3f( nl ) + vec3f( 0.3, 0.17, 0.12 ) ) / vec3f( 1.3, 1.17, 1.12 ), vec3f( 0.0 ) );
	return max( wrap - vec3f( max( nl, 0.0 ) ), vec3f( 0.0 ) ) * albedo * 0.16;
}
`,
} );

// Material options for the skinned surfers. skin: WGSL test of the texture regions that are bare skin;
// tint: extra WGSL recolouring the suit or the cap first
export const wetSurfer = ( skin, tint = '' ) => ( {
	modules: [ wetModule ],
	defines: { CLEARCOAT: 1 },
	surface: /* wgsl */`
	${ tint }
	let wp = vec3f( in.uv * 420.0, 3.0 );
	let bead = wetBeads( wp, 0.66 );
	let run = gpFbm( vec3f( in.uv * vec2f( 46.0, 13.0 ), 1.0 ) ); // where the film has drained
	if ( ${ skin } ) {
		s.translucency = skinBleed( s.normal, s.albedo );
		s.roughness = mix( 0.38, 0.55, run );
		s.clearcoat = mix( 0.75, 0.25, run );
	} else {
		// neoprene: fine knit under the water, a little lighter where it has drained
		let knit = gpNoise( vec3f( in.uv * 900.0, 7.0 ) );
		s.albedo *= mix( 0.8, 1.2, run ) * mix( 0.9, 1.1, knit );
		s.roughness = clamp( s.roughness * mix( 0.75, 1.25, run ), 0.25, 0.8 );
		s.clearcoat = mix( 0.9, 0.2, smoothstep( 0.35, 0.65, run ) );
	}
	s.clearcoatRoughness = mix( 0.12, 0.34, run );
	s.clearcoatNormal = gpBump( in.P, normalize( mix( in.N, s.normal, 0.6 ) ), bead * 0.0011 );
	s.clearcoat = max( s.clearcoat, bead );
`,
} );

export function createBoardMaterial() {

	const m = createPropMaterial( 'surfboard', { clearcoat: true, modules: [ wetModule ], varyings: { vDeck: 'f32' }, vertex: 'o.vDeck = v.normal.y;' } );
	m.surface += /* wgsl */`
	if ( rough < 0.5 ) {
		// polished resin over glass cloth
		let old = gpFbm( lp * vec3f( 5.0, 5.0, 2.2 ) );
		let weave = sin( lp.x * 1500.0 ) * sin( lp.z * 1500.0 ) * ( 1.0 - smoothstep( 0.3, 1.2, fwidth( lp.x * 1500.0 ) + fwidth( lp.z * 1500.0 ) ) );
		s.albedo *= mix( vec3f( 0.86, 0.82, 0.72 ), vec3f( 1.04 ), smoothstep( 0.25, 0.7, old ) ) * ( 1.0 + weave * 0.03 );
		let scuff = smoothstep( 0.6, 0.85, gpFbm( vec3f( lp.x * 60.0 + lp.z * 17.0, lp.y * 30.0, lp.z * 14.0 - lp.x * 9.0 ) ) );
		s.albedo *= 1.0 - scuff * 0.1;
		// wax rubbed on the deck where the feet and chest go: milky, bumpy and dull
		let deck = smoothstep( 0.3, 0.8, in.vs.vDeck ) * smoothstep( 0.95, 0.6, abs( lp.z ) );
		let bump = gpNoise( lp * 130.0 );
		let wax = deck * smoothstep( 0.38, 0.6, gpFbm( lp * vec3f( 9.0, 9.0, 6.0 ) ) ) * smoothstep( 0.3, 0.6, bump );
		s.albedo = mix( s.albedo, vec3f( 0.74, 0.72, 0.64 ), wax * 0.4 );
		s.roughness = mix( mix( 0.22, 0.4, old ), 0.7, wax );
		let bead = wetBeads( lp * 95.0, 0.62 );
		s.normal = gpBump( P, s.normal, wax * bump * 0.0008 );
		s.clearcoat = max( 1.0 - wax * 0.85, bead );
		s.clearcoatRoughness = 0.05 + 0.1 * old + scuff * 0.15;
		s.clearcoatNormal = gpBump( P, in.N, bead * 0.0016 + wax * bump * 0.0008 );
	} else {
		// the foam pad under the feet: soaked and dark, with water standing in the grooves
		let groove = smoothstep( 0.55, 0.95, sin( lp.x * 420.0 ) * sin( lp.z * 420.0 ) );
		s.albedo *= 1.0 - groove * 0.4;
		s.clearcoat = 0.25 + groove * 0.5;
		s.clearcoatRoughness = 0.25;
		s.normal = gpBump( P, s.normal, - groove * 0.001 );
	}
`;
	return m;

}
