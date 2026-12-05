import type { ReadText } from "../data/source.ts"

const CATALOG = {
  generated: "2026-10-10",
  files: [
    {
      file: "deputies/init.csv",
      entity: "deputy",
      features: [
        { column: "first_name", title: "Prénom", type: "text" },
        { column: "group", title: "Groupe politique", type: "category", values: "deputies/values/group.csv" },
        { column: "age", title: "Âge", type: "number" },
        { column: "in_office", title: "En exercice", type: "category", values: "deputies/values/yes_no.csv" },
      ],
    },
    {
      file: "deputies/votes/other.csv",
      entity: "deputy",
      columnsOf: { entity: "vote", feature: { title: "Position de vote", type: "category", values: "deputies/values/vote_position.csv" } },
    },
    {
      file: "votes/votes.csv",
      entity: "vote",
      rows: 2,
      features: [
        { column: "kind", title: "Type", type: "category", values: "votes/values/kind.csv" },
        { column: "result", title: "Résultat", type: "category", values: "votes/values/result.csv" },
      ],
    },
  ],
}

const VOTES = `vote_id,number,date,title,kind,result,major,bill,file,url
VTANR5L17V1,1,2024-10-08,"la motion de censure déposée par M. Boris Vallaud, Mme Mathilde Panot et 188 de leurs collègues.",censure_motion,rejected,yes,,deputies/votes/other.csv,https://www.assemblee-nationale.fr/dyn/17/scrutins/1
VTANR5L17V242,242,2024-11-04,l'ensemble de la deuxième partie du projet de loi de financement de la sécurité sociale pour 2025 (première lecture).,ordinary,adopted,yes,,deputies/votes/other.csv,https://www.assemblee-nationale.fr/dyn/17/scrutins/242
`

const MAP_POINTS: readonly (readonly [string, number, number])[] = [
  ["94-10", 2.4, 48.8],
  ["62-11", 2.9, 50.4],
  ["83-7", 6, 43.1],
  ["36-2", 1.7, 46.8],
  ["75-1", 2.3, 48.9],
]

export const FILES: Readonly<Record<string, string>> = {
  "catalog.json": JSON.stringify(CATALOG),
  "deputies/init.csv": `deputy_id,first_name,last_name,group,age,in_office,constituency,photo,civility,birth_date,department,department_number,constituency_number,mandate_periods
PA720892,Mathilde,Panot,LFI-NFP,36,yes,94-10,,Mme,1989-04-15,Val-de-Marne,94,10,2024-07-01/
PA720614,Marine,Le Pen,RN,58,yes,62-11,photos/PA720614.webp,Mme,1968-08-05,Pas-de-Calais,62,11,2024-07-01/
PA796042,Frédéric,Boccaletti,RN,52,no,83-7,,M.,1974-03-11,Var,83,7,2024-07-08/2026-11-09
PA796046,Isabelle,Delyon,NI,71,yes,83-7,,Mme,1955-02-01,Var,83,7,2026-11-10/
PA1327,Nicolas,Forissier,DR,65,no,36-2,,M.,1961-02-17,Indre,36,2,2024-07-08/2025-11-12
PA841151,Alix,Fruchon,LIOT,32,yes,36-2,,Mme,1994-01-01,Indre,36,2,2025-11-13/
PA795000,Paul,Durand,LIOT,47,no,75-1,,M.,1979-05-02,Paris,75,1,2024-07-08/2025-03-01
`,
  "deputies/values/group.csv": `value,label_fr,short_fr,color
LFI-NFP,La France insoumise - Nouveau Front Populaire,LFI-NFP,#C00D0D
LIOT,"Libertés, Indépendants, Outre-mer et Territoires",LIOT,#FFD96F
NI,Non inscrit,NI,#8D949A
DR,Droite Républicaine,DR,#8CB0DC
RN,Rassemblement National,RN,#313567
`,
  "deputies/values/vote_position.csv": "value,label_fr\nfor,Pour\nagainst,Contre\nabstain,Abstention\nnot_voting,Non-votant\nabsent,Absent\n",
  "deputies/votes/other.csv": `deputy_id,VTANR5L17V1,VTANR5L17V242
PA720892,for,against
PA720614,,for
PA796042,for,not_voting
PA1327,,abstain
PA841151,,
PA796046,,
PA795000,,for
`,
  "constituencies/map.geojson": JSON.stringify({
    type: "FeatureCollection",
    features: MAP_POINTS.map(([constituency, lon, lat]) => ({
      type: "Feature",
      properties: { constituency, point_lon: lon, point_lat: lat },
      geometry: { type: "MultiPolygon", coordinates: [[[[lon, lat], [lon + 0.1, lat], [lon, lat + 0.1], [lon, lat]]]] },
    })),
  }),
  "seats/hemicycle.csv": `seat,x,y,deputy,constituency
12,0.5625,0,,
36,0.7173,-0.219,PA720614,62-11
206,0.5108,-0.6318,PA841151,36-2
623,-0.8309,-0.2742,PA720892,94-10
`,
  "votes/votes.csv": VOTES,
  "votes/values/kind.csv": "value,label_fr\nordinary,Scrutin public ordinaire\nsolemn,Scrutin public solennel\ncensure_motion,Motion de censure\n",
  "votes/values/result.csv": "value,label_fr\nadopted,Adopté\nrejected,Rejeté\n",
}

export function readerOf(files: Readonly<Record<string, string>>): ReadText {
  return path => {
    const text = files[path]
    return text === undefined ? Promise.reject(new Error(`${path}: HTTP 404`)) : Promise.resolve(text)
  }
}
