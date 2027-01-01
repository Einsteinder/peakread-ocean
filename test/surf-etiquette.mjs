import assert from 'node:assert/strict';
import { Etiquette, YOU, THEM } from '../src/surf/Etiquette.js';

const share = ( respect ) => {

	const e = new Etiquette();
	e.respect = respect;
	let you = 0;
	for ( let i = 0; i < 60; i ++ ) if ( e.next() === YOU ) you ++;
	return you / 60;

};
assert.equal( new Etiquette().turn, THEM );
assert.ok( Math.abs( share( 0 ) - 1 / 2 ) < 0.05 );
assert.ok( Math.abs( share( 3 ) - 2 / 3 ) < 0.05 );
assert.ok( Math.abs( share( - 3 ) - 1 / 3 ) < 0.05 );
const e = new Etiquette();
for ( let i = 0; i < 9; i ++ ) e.yielded();
assert.equal( e.respect, 5 );
assert.equal( e.level, 'Local' );
for ( let i = 0; i < 9; i ++ ) e.droppedIn();
assert.equal( e.respect, - 5 );
assert.ok( e.hostile && e.level === 'Wave hog' );
console.log( 'surf etiquette: all passed' );
