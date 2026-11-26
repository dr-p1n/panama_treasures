// Text of /consulta-digital (the hub), /consulta-digital/quilate and /consulta-digital/buril. Spanish only, "tú".
//
// Rules for this file (scripts/test-consulta-digital.mjs enforces the checkable ones):
//   - no prices, discounts or offers: "Los precios solo se dan en el local";
//   - the only buying wording is the sentence Julio approved on 2026-11-24 for Buril ("También compramos oro, y te explicamos cómo lo medimos");
//   - no Review or AggregateRating markup anywhere under /consulta-digital.
// DRAFT: Daniel approves the Quilate text (and the Gema parts of Buril), Dario approves the Buril text, before this reaches main.

export const SITE = 'https://panamatreasures.com';

export const CONSULTA_PATHS = {
  hub: '/consulta-digital',
  quilate: '/consulta-digital/quilate',
  buril: '/consulta-digital/buril',
} as const;

export const PRICE_LINE = 'Los precios solo se dan en el local.';

export interface Faq {
  q: string;
  a: string;
}

export const STORE = {
  address: 'Al lado de Repostería Aida, Casa 97, Vía Belisario Porras, frente a C. Belén, San Francisco, Ciudad de Panamá',
  hours: 'Lunes a viernes de 10:00 a 17:00, sábados de 10:00 a 15:00, domingo cerrado',
};

// ── Hub ──
export const HUB = {
  title: 'Consulta digital de joyas, gemas y relojes | Panama Treasures',
  description:
    'Lee de qué está hecha tu joya con Quilate y qué define el valor de tu pieza con Buril. Daniel y Dario la confirman en el local de Panama Treasures, en Ciudad de Panamá.',
  h1: 'Consulta digital: lee tu joya, gema o reloj antes de visitarnos',
  intro:
    '¿No tienes tiempo de pasarte por el local? Comparte lo que tienes y te respondemos. Aquí hay dos formas de leer una pieza: Quilate, el algoritmo de Daniel, dice de qué está hecha; Buril, el workshop de Dario, dice qué define su valor. Las dos dan una primera lectura y la confirmación es en persona.',
  steps: [
    { title: 'Elige la consulta', text: 'Quilate para metales y piedras, Buril para joyas y relojes. Si dudas, empieza por Quilate.' },
    { title: 'Responde lo que sepas', text: '«No sé» es una respuesta válida. La lectura cambia con cada respuesta, y puedes ver qué pesa más.' },
    { title: 'Comparte y te respondemos', text: 'Descarga tu reporte en PDF o envíalo por WhatsApp. Daniel o Dario lo revisan y te contestan.' },
  ],
  faq: [
    {
      q: '¿Es una tasación?',
      a: `No. Es una primera lectura hecha con lo que respondes, sin ver la pieza. Daniel o Dario la confirman con la pieza en la mano. ${PRICE_LINE}`,
    },
    {
      q: '¿Qué pasa con mis datos?',
      a: 'La lectura y el PDF se arman en tu dispositivo y no se guardan; si compartes por WhatsApp, el mensaje lo envías tú. Solo si decides compartir tu pieza con el formulario «Comparte tu pieza», guardamos tu nombre, tu contacto y lo que indiques, para responderte.',
    },
    {
      q: '¿Cuál uso, Quilate o Buril?',
      a: 'Quilate lee el material: qué metal o piedra es y qué tan segura es esa lectura. Buril lee el oficio, la firma y la historia de joyas y relojes. Para una gema, Buril usa el motor de Quilate en su pestaña Gema.',
    },
    {
      q: '¿Dónde queda el local?',
      a: `${STORE.address}. ${STORE.hours}.`,
    },
  ] satisfies Faq[],
};

// ── Quilate ──
export const QUILATE = {
  title: 'Cómo leer el sello de tu joya de oro, plata o platino | Quilate',
  description:
    'Quilate es el algoritmo de Daniel, joyero de Panama Treasures: elige de qué crees que está hecha tu pieza, añade el sello y obtén una primera lectura. Daniel la confirma en el local.',
  h1: '¿De qué está hecha tu joya? Lee el sello y la gema',
  eyebrow: 'Quilate · el algoritmo de Daniel',
  intro:
    'Quilate es el algoritmo de Daniel, el joyero de Panama Treasures. Eliges de qué crees que está hecha tu pieza, añades el sello si lo tiene y obtienes una primera lectura que cambia con cada respuesta. Daniel la confirma con la pieza en la mano, en el local.',
  small: `Es una primera lectura, no una tasación. ${PRICE_LINE}`,
  stepsTitle: 'Los cuatro pasos de una lectura',
  steps: [
    { title: 'Material', text: 'Oro, plata, platino o una piedra. Si no lo sabes, la lectura queda «por identificar».' },
    { title: 'Sello o certificado', text: 'Es lo que más pesa: un sello legible o un certificado de laboratorio.' },
    { title: 'Certeza', text: 'Tres niveles: por identificar, probable y documentada. Sin papeles, nunca llega a documentada.' },
    { title: 'Revisión en persona', text: 'Daniel confirma la lectura con la pieza en la mano.' },
  ],
  hallmarkTitle: 'Qué dice el sello de tu joya',
  hallmarkIntro:
    'Un sello es un número grabado, normalmente en el cierre o en el interior del anillo. Indica cuántas partes de cada 1000 son metal puro: un 750 es oro de 18 quilates, y el resto es la aleación que le da dureza.',
  hallmarkNote: 'Un sello legible respalda la lectura, pero Daniel la confirma con la pieza en la mano.',
  stonesTitle: 'Piedras: tratamiento y laboratorio',
  stonesText: [
    'Los tratamientos, como el aceite en las esmeraldas o el calor en los zafiros, son comunes y aceptados. Lo que importa es que se digan.',
    'Distinguir un diamante natural de uno de laboratorio puede requerir un laboratorio. Si hace falta, Daniel te lo dirá.',
  ],
  notPriceTitle: 'Es una lectura, no un precio',
  notPriceText: `Quilate dice de qué está hecha tu pieza. Buril dice qué define su valor. Ninguna de las dos da precios ni es un avalúo. ${PRICE_LINE}`,
  faq: [
    {
      q: '¿Cómo sé si mi oro es de verdad?',
      a: 'Busca el sello, normalmente en el cierre o en el interior del anillo. Un 417, 585, 750, 916 o 999 indica la pureza del oro: 10, 14, 18, 22 o 24 quilates. Sin sello no se puede afirmar nada, y por eso Daniel lo revisa con la pieza en la mano.',
    },
    {
      q: '¿24 k es lo mismo que 999?',
      a: 'Sí. Un 999 significa que 999 partes de cada 1000 son oro puro, que equivale a 24 quilates. Un 750 son 18 quilates y un 585, 14 quilates.',
    },
    {
      q: '¿Qué hago si mi joya no tiene sello?',
      a: 'Elige «Sin sello» o «No sé». La lectura queda en «probable» o «por identificar» y Daniel la confirma en persona. Que no tenga sello no la descarta.',
    },
    {
      q: '¿Quilate me dice cuánto vale mi pieza?',
      a: `No. Da una primera lectura del material y, si indicas el peso, cuántos gramos de metal puro hay. Es contenido de metal, no un precio. ${PRICE_LINE}`,
    },
    {
      q: '¿Y las piedras?',
      a: 'Quilate lee diamantes, esmeraldas, rubíes y zafiros con el tamaño, el certificado de laboratorio, el tratamiento declarado, el origen y si están montadas o sueltas. Un certificado es lo que más pesa para que la lectura sea documentada.',
    },
    {
      q: '¿Guardan lo que respondo?',
      a: 'No. La lectura y el PDF se arman en tu dispositivo y no se guardan, y si compartes por WhatsApp el mensaje lo envías tú. Solo si usas el formulario «Comparte tu pieza» de Consulta digital guardamos tu nombre, tu contacto y lo que indiques.',
    },
  ] satisfies Faq[],
};

// ── Buril ──
export const BURIL = {
  title: '¿Qué define el valor de una joya o un reloj? | Buril · Panama Treasures',
  description:
    'Buril es el workshop de Dario, relojero de Panama Treasures: responde sobre oficio, exclusividad, demanda e historia y ubica tu joya o reloj en uno de cuatro niveles. Dario lo confirma en el local.',
  h1: '¿Qué define el valor de una joya o un reloj? El workshop de Dario',
  eyebrow: 'Buril · el workshop de Dario',
  intro:
    'Buril es el workshop de Dario, el relojero de Panama Treasures. Cuéntale qué pieza tienes: él mide cuánto oficio tiene, qué tan exclusiva es, cuánto se pregunta por ella hoy y qué historia lleva. Si es una gema, usa la pestaña Gema para una lectura breve. Dario confirma la lectura con la pieza en la mano, en el local.',
  small: PRICE_LINE,
  factorsTitle: 'Cómo lee Dario una pieza: cuatro factores',
  factorsText:
    'No todos pesan igual: el oficio es el que más pesa y la demanda del momento pesa menos, porque cambia rápido. Cada factor se responde de 1 a 5.',
  tiersTitle: 'Los cuatro niveles',
  tiersText:
    'Con las respuestas, Buril ubica la pieza en uno de cuatro niveles. Cuando hay duda, se baja un escalón y se dice que la lectura puede subir con la pieza en la mano.',
  notPriceTitle: 'Es una lectura, no un precio',
  notPriceText: `Buril no da precios, no es un avalúo y no es una propuesta de compra. ${PRICE_LINE}`,
  faq: [
    {
      q: '¿Qué significa que una pieza tenga «oficio»?',
      a: 'Que hay trabajo hecho a mano o de taller más allá del material: engaste, calado, grabado fino, simetría y detalle. Es el factor que más pesa en la lectura.',
    },
    {
      q: '¿Compran oro?',
      a: `Sí. También compramos oro, y te explicamos cómo lo medimos. ${PRICE_LINE}`,
    },
    {
      q: '¿Revisan relojes?',
      a: 'Sí. Buril tiene una pestaña Reloj con sus propios factores. Dario confirma la lectura con el reloj en la mano; para autenticar una pieza, mira nuestros servicios.',
    },
    {
      q: '¿Qué es una pieza de colección?',
      a: 'Una pieza que se estudia y se colecciona: su oficio, su rareza o su historia pesan más que su material. Es el nivel más alto de Buril.',
    },
    {
      q: '¿Por qué mi pieza quedó en un nivel más bajo de lo que esperaba?',
      a: 'Si la lectura queda justo por encima de un escalón, la mostramos en el de abajo. Con la pieza en la mano puede subir. Dario te explica por qué.',
    },
    {
      q: '¿Y si no puedo ir al local?',
      a: `Descarga el reporte en PDF o compártelo por WhatsApp con Dario y te responderemos. ${PRICE_LINE}`,
    },
  ] satisfies Faq[],
};
