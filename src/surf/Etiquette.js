// The rules of the lineup, without any graphics: whose wave the next one is, and what the
// others think of you. One surfer per wave; letting someone have theirs earns respect,
// dropping in on them costs it, and respect decides how many waves you are given.
export const YOU = 'you', THEM = 'them';

const LEVELS = [ [ 4, 'Local' ], [ 2, 'Welcome' ], [ 0, 'New face' ], [ - 2, 'Rude' ], [ - 9, 'Wave hog' ] ];

export class Etiquette {

	constructor() {

		this.respect = 0; // -5..5
		this.yields = 0;
		this.dropIns = 0;
		this.since = 0; // waves the others have had since your last one
		this.given = 0; // waves you have had in a row
		this.turn = THEM; // the first wave is theirs: watch one, then go

	}

	get level() {

		return LEVELS.find( ( [ min ] ) => this.respect >= min )[ 1 ];

	}

	// they stop waiting for you, and take off on your waves too
	get hostile() {

		return this.respect <= - 3;

	}

	// wave over: who is next. Liked: two waves of three are yours. Disliked: one of three
	next() {

		if ( this.turn === THEM ) {

			this.since ++;
			this.given = 0;

		} else {

			this.given ++;
			this.since = 0;

		}

		if ( this.turn === YOU ) this.turn = this.respect >= 2 && this.given < 2 ? YOU : THEM;
		else this.turn = this.since >= ( this.respect < 0 ? 2 : 1 ) ? YOU : THEM;
		return this.turn;

	}

	change( by ) {

		this.respect = Math.max( - 5, Math.min( 5, this.respect + by ) );

	}

	yielded() {

		this.yields ++;
		this.change( 1 );

	}

	droppedIn() {

		this.dropIns ++;
		this.change( - 2 );

	}

}
