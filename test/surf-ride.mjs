// How a ride feels, without a screen: the board must carve, not snap.
import assert from 'node:assert/strict';
import { Rider } from '../src/surf/Rider.js';

const DT = 1 / 60, DEPTH = 2.5;
function rider() {

	const r = Object.assign( Object.create( Rider.prototype ), { pos: { x: 0, y: 0, z: 0 }, sea: { x: 0, z: 1 }, vx: 0, vz: - 5, state: 'paddle', rise: 0, along: 0 } );
	r.takeOff( 2, 1 );
	return r;

}
// runs the ride for some seconds, returns what happened on the way
function run( r, seconds, side, down ) {

	const log = [];
	for ( let i = 0; i < seconds / DT; i ++ ) {

		r.riseT += DT;
		const before = { theta: r.theta, along: r.along };
		r.rideStep( DT, [], [], DEPTH, side, down );
		log.push( { speed: r.speed, face: r.face, theta: r.theta, along: r.along, swing: Math.abs( r.theta - before.theta ) / DT, jerk: Math.abs( r.along - before.along ) / DT } );

	}
	return log;

}
const max = ( log, k ) => Math.max( ...log.map( ( l ) => l[ k ] ) ), end = ( log ) => log.at( - 1 );
const show = ( name, log ) => console.log( name.padEnd( 10 ), 'speed', end( log ).speed.toFixed( 1 ), 'max', max( log, 'speed' ).toFixed( 1 ), 'along', end( log ).along.toFixed( 1 ), 'face', end( log ).face.toFixed( 2 ), 'angle', ( end( log ).theta * 57.3 ).toFixed( 0 ), 'swing', max( log, 'swing' ).toFixed( 2 ), 'jerk', max( log, 'jerk' ).toFixed( 1 ) );

const r = rider();
run( r, 1.5, 0, 0 );
const go = run( r, 2, 1, 0 ); show( 'hold line', go );
assert( end( go ).along > 5.5, 'holding the key outruns the whitewater' );
const climb = run( r, 1, 1, - 1 ); show( 'climb', climb );
assert( end( climb ).face < end( go ).face - 0.3 && end( climb ).speed < end( go ).speed, 'climbing spends speed' );
const drop = run( r, 1, 1, 1 ); show( 'drop', drop );
assert( end( drop ).face > end( climb ).face + 0.8 && max( drop, 'speed' ) > end( climb ).speed + 1, 'dropping gains speed' );
const ease = run( r, 2, 0, 0 ); show( 'let go', ease );
assert( end( ease ).along > 2.5 && end( ease ).along < 5, 'letting go slows down but keeps the line' );
const cut = run( r, 1.6, - 1, 0 ); show( 'cutback', cut );
assert( end( cut ).along < - 3, 'the other way turns the board round' );
assert( cut.slice( 0, 12 ).every( ( l ) => l.along > 0 ), 'but not at once' );
for ( const log of [ go, climb, drop, ease, cut ] ) assert( max( log, 'swing' ) <= 2.51 && log.every( ( l ) => l.face > 1.1 && l.face < 3.8 && Number.isFinite( l.speed ) ) );
const a = rider(), b = rider();
run( a, 3, 1, 0 ); run( b, 3, 1, 0 );
run( a, 0.1, 1, - 1 ); run( b, 0.5, 1, - 1 );
assert( a.theta < b.theta && a.face > b.face, 'a tap does less than a hold' );
const soft = rider(), full = rider();
run( soft, 4, 0.5, 0 ); run( full, 4, 1, 0 );
assert( soft.along < full.along - 0.8, 'half a stick is half the drive' );
console.log( 'surf-ride ok' );
