import { artPiece, pick, WOODBLOCK_ARTISTS } from "./art";
import type { Piece, PieceContext } from "./types";

// The 72 Japanese micro-seasons (shichijūni kō), in calendar order from Jan 1.
// Start dates are the usual approximations; the real ones drift by a day per year.

export type MicroSeason = {
	/** Start date as [month (1-12), day]. */
	start: [number, number];
	romaji: string;
	english: string;
};

export const MICRO_SEASONS: MicroSeason[] = [
	{
		start: [1, 1],
		romaji: "Yuki watarite mugi nobiru",
		english: "Wheat sprouts under snow",
	},
	{
		start: [1, 5],
		romaji: "Seri sunawachi sakau",
		english: "Parsley flourishes",
	},
	{
		start: [1, 10],
		romaji: "Shimizu atataka o fukumu",
		english: "Springs thaw",
	},
	{
		start: [1, 15],
		romaji: "Kiji hajimete naku",
		english: "Pheasants start to call",
	},
	{ start: [1, 20], romaji: "Fuki no hana saku", english: "Butterburs bud" },
	{
		start: [1, 25],
		romaji: "Sawamizu kōri tsumeru",
		english: "Ice thickens on streams",
	},
	{
		start: [1, 30],
		romaji: "Niwatori hajimete toya ni tsuku",
		english: "Hens start laying eggs",
	},
	{
		start: [2, 4],
		romaji: "Harukaze kōri o toku",
		english: "East wind melts the ice",
	},
	{
		start: [2, 9],
		romaji: "Kōō kenkan su",
		english: "Bush warblers start singing in the mountains",
	},
	{
		start: [2, 14],
		romaji: "Uo kōri o izuru",
		english: "Fish emerge from the ice",
	},
	{
		start: [2, 19],
		romaji: "Tsuchi no shō uruoi okoru",
		english: "Rain moistens the soil",
	},
	{
		start: [2, 24],
		romaji: "Kasumi hajimete tanabiku",
		english: "Mist starts to linger",
	},
	{
		start: [3, 1],
		romaji: "Sōmoku mebae izuru",
		english: "Grass sprouts, trees bud",
	},
	{
		start: [3, 6],
		romaji: "Sugomori mushito o hiraku",
		english: "Hibernating insects surface",
	},
	{
		start: [3, 11],
		romaji: "Momo hajimete saku",
		english: "First peach blossoms",
	},
	{
		start: [3, 16],
		romaji: "Namushi chō to naru",
		english: "Caterpillars become butterflies",
	},
	{
		start: [3, 21],
		romaji: "Suzume hajimete sukuu",
		english: "Sparrows start to nest",
	},
	{
		start: [3, 26],
		romaji: "Sakura hajimete saku",
		english: "First cherry blossoms",
	},
	{
		start: [3, 31],
		romaji: "Kaminari sunawachi koe o hassu",
		english: "Distant thunder",
	},
	{ start: [4, 5], romaji: "Tsubame kitaru", english: "Swallows return" },
	{ start: [4, 10], romaji: "Kōgan kaeru", english: "Wild geese fly north" },
	{
		start: [4, 15],
		romaji: "Niji hajimete arawaru",
		english: "First rainbows",
	},
	{
		start: [4, 20],
		romaji: "Ashi hajimete shōzu",
		english: "First reeds sprout",
	},
	{
		start: [4, 25],
		romaji: "Shimo yamite nae izuru",
		english: "Last frost, rice seedlings grow",
	},
	{ start: [4, 30], romaji: "Botan hana saku", english: "Peonies bloom" },
	{
		start: [5, 5],
		romaji: "Kawazu hajimete naku",
		english: "Frogs start singing",
	},
	{ start: [5, 10], romaji: "Mimizu izuru", english: "Worms surface" },
	{ start: [5, 15], romaji: "Takenoko shōzu", english: "Bamboo shoots sprout" },
	{
		start: [5, 21],
		romaji: "Kaiko okite kuwa o hamu",
		english: "Silkworms start feasting on mulberry leaves",
	},
	{ start: [5, 26], romaji: "Benibana sakau", english: "Safflowers bloom" },
	{
		start: [5, 31],
		romaji: "Mugi no toki itaru",
		english: "Wheat ripens and is harvested",
	},
	{
		start: [6, 6],
		romaji: "Kamakiri shōzu",
		english: "Praying mantises hatch",
	},
	{
		start: [6, 11],
		romaji: "Kusaretaru kusa hotaru to naru",
		english: "Rotten grass becomes fireflies",
	},
	{ start: [6, 16], romaji: "Ume no mi kibamu", english: "Plums turn yellow" },
	{
		start: [6, 21],
		romaji: "Natsukarekusa karuru",
		english: "Self-heal withers",
	},
	{ start: [6, 27], romaji: "Ayame hana saku", english: "Irises bloom" },
	{ start: [7, 2], romaji: "Hange shōzu", english: "Crow-dipper sprouts" },
	{ start: [7, 7], romaji: "Atsukaze itaru", english: "Warm winds blow" },
	{
		start: [7, 12],
		romaji: "Hasu hajimete hiraku",
		english: "First lotus blossoms",
	},
	{
		start: [7, 17],
		romaji: "Taka sunawachi waza o narau",
		english: "Hawks learn to fly",
	},
	{
		start: [7, 23],
		romaji: "Kiri hajimete hana o musubu",
		english: "Paulownia trees produce seeds",
	},
	{
		start: [7, 29],
		romaji: "Tsuchi uruōte mushi atsushi",
		english: "Earth is damp, air is humid",
	},
	{
		start: [8, 3],
		romaji: "Taiu tokidoki furu",
		english: "Great rains sometimes fall",
	},
	{ start: [8, 8], romaji: "Suzukaze itaru", english: "Cool winds blow" },
	{ start: [8, 13], romaji: "Higurashi naku", english: "Evening cicadas sing" },
	{ start: [8, 18], romaji: "Fukaki kiri matō", english: "Thick fog descends" },
	{
		start: [8, 23],
		romaji: "Wata no hana shibe hiraku",
		english: "Cotton flowers bloom",
	},
	{
		start: [8, 28],
		romaji: "Tenchi hajimete samushi",
		english: "Heat starts to die down",
	},
	{
		start: [9, 2],
		romaji: "Kokumono sunawachi minoru",
		english: "Rice ripens",
	},
	{
		start: [9, 8],
		romaji: "Kusa no tsuyu shiroshi",
		english: "Dew glistens white on grass",
	},
	{ start: [9, 13], romaji: "Sekirei naku", english: "Wagtails sing" },
	{ start: [9, 18], romaji: "Tsubame saru", english: "Swallows leave" },
	{
		start: [9, 23],
		romaji: "Kaminari sunawachi koe o osamu",
		english: "Thunder ceases",
	},
	{
		start: [9, 28],
		romaji: "Mushi kakurete to o fusagu",
		english: "Insects hole up underground",
	},
	{
		start: [10, 3],
		romaji: "Mizu hajimete karuru",
		english: "Farmers drain the fields",
	},
	{ start: [10, 8], romaji: "Kōgan kitaru", english: "Wild geese return" },
	{
		start: [10, 13],
		romaji: "Kiku no hana hiraku",
		english: "Chrysanthemums bloom",
	},
	{
		start: [10, 18],
		romaji: "Kirigirisu to ni ari",
		english: "Crickets chirp around the door",
	},
	{ start: [10, 23], romaji: "Shimo hajimete furu", english: "First frost" },
	{
		start: [10, 28],
		romaji: "Kosame tokidoki furu",
		english: "Light rains sometimes fall",
	},
	{
		start: [11, 2],
		romaji: "Momiji tsuta kibamu",
		english: "Maple leaves and ivy turn yellow",
	},
	{
		start: [11, 7],
		romaji: "Tsubaki hajimete hiraku",
		english: "Camellias bloom",
	},
	{
		start: [11, 12],
		romaji: "Chi hajimete kōru",
		english: "Land starts to freeze",
	},
	{ start: [11, 17], romaji: "Kinsenka saku", english: "Daffodils bloom" },
	{ start: [11, 22], romaji: "Niji kakurete miezu", english: "Rainbows hide" },
	{
		start: [11, 27],
		romaji: "Kitakaze konoha o harau",
		english: "North wind blows the leaves from the trees",
	},
	{
		start: [12, 2],
		romaji: "Tachibana hajimete kibamu",
		english: "Tachibana citrus leaves start to turn yellow",
	},
	{
		start: [12, 7],
		romaji: "Sora samuku fuyu to naru",
		english: "Cold sets in, winter begins",
	},
	{
		start: [12, 12],
		romaji: "Kuma ana ni komoru",
		english: "Bears start hibernating in their dens",
	},
	{
		start: [12, 16],
		romaji: "Sake no uo muragaru",
		english: "Salmon gather and swim upstream",
	},
	{
		start: [12, 22],
		romaji: "Natsukarekusa shōzu",
		english: "Self-heal sprouts",
	},
	{
		start: [12, 27],
		romaji: "Sawashika no tsuno otsuru",
		english: "Deer shed antlers",
	},
];

const key = ([month, day]: [number, number]) => month * 100 + day;

/** The micro-season a date falls in, plus the day the next one starts. */
export function microSeasonFor(date: Date): {
	season: MicroSeason;
	next: MicroSeason;
} {
	const today = key([date.getMonth() + 1, date.getDate()]);
	let index = 0;
	for (let i = 0; i < MICRO_SEASONS.length; i++) {
		if (key(MICRO_SEASONS[i].start) <= today) index = i;
	}
	return {
		season: MICRO_SEASONS[index],
		next: MICRO_SEASONS[(index + 1) % MICRO_SEASONS.length],
	};
}

function microSeasonLines(ctx: PieceContext): string[] {
	const { season, next } = microSeasonFor(ctx.now);
	const fmt = new Intl.DateTimeFormat("en-US", {
		month: "short",
		day: "numeric",
	});
	const year = ctx.now.getFullYear();
	const from = fmt.format(new Date(year, season.start[0] - 1, season.start[1]));
	// Day 0 of a month is the last day of the previous one.
	const to = fmt.format(new Date(year, next.start[0] - 1, next.start[1] - 1));
	const artist = pick(WOODBLOCK_ARTISTS);
	return [
		`Concept: the current Japanese micro-season (one of the 72 kō), "${season.english}" (${season.romaji}), ${from} – ${to}.`,
		`Paint it as a Japanese woodblock print in the manner of ${artist}: a ${ctx.edition === "morning" ? "dawn or morning" : "dusk or night"} scene that shows the micro-season's image, literally and poetically.`,
		`Title format: "${season.english}, after ${artist}". Caption format: "${season.english} · ${from} – ${to}".`,
	];
}

export function microSeasonPiece(ctx: PieceContext): Promise<Piece> {
	return artPiece(ctx, microSeasonLines(ctx));
}
