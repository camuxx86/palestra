// Libreria esercizi a basso carico lombare: macchine e panche con schiena appoggiata,
// niente carico assiale, flessioni/torsioni del busto sotto carico, affondi, impatti.
// img = id della cartella in free-exercise-db (Unlicense): le foto si caricano da GitHub
// e restano in cache. draw = illustrazione interna (js/drawings.js) quando la foto non c'è.
// Muscoli: nomi della mappa del corpo (js/bodymap.js). p = principali, s = secondari.
(function (root) {
  'use strict';
  const IMG_BASE = 'https://raw.githubusercontent.com/yuhonas/free-exercise-db/main/exercises/';

  const E = (id, name, group, type, img, p, s, note) => ({ id, name, group, type, img, p, s: s || [], note: note || '' });
  // Avvisi sulle foto che mostrano un'esecuzione meno prudente per la schiena (foto controllate una a una).
  const PHOTO_WARN = {
    'leg-press': 'Nella foto le ginocchia arrivano al petto e il bacino si stacca: tu fermati prima, con il bacino sempre appoggiato.',
    'shoulder-press-manubri': 'Nella foto lo schienale non è a 90° e la schiena non è appoggiata: tu usa lo schienale verticale e resta appoggiato.',
    'lat-machine': 'Nella foto il busto è molto inclinato all\'indietro: tu tienilo quasi verticale, senza slanci.'
  };

  const LIBRARY = [
    // Petto
    E('panca-piana-manubri', 'Panca piana manubri', 'Petto', 'peso', 'Dumbbell_Bench_Press', ['chest'], ['triceps', 'front-deltoids'], 'Piedi a terra, schiena appoggiata: non inarcare la zona lombare.'),
    E('panca-inclinata-manubri', 'Panca inclinata manubri', 'Petto', 'peso', 'Incline_Dumbbell_Press', ['chest', 'front-deltoids'], ['triceps']),
    E('chest-press', 'Chest press', 'Petto', 'peso', 'Leverage_Chest_Press', ['chest'], ['triceps', 'front-deltoids']),
    E('chest-press-inclinata', 'Chest press inclinata', 'Petto', 'peso', 'Leverage_Incline_Chest_Press', ['chest', 'front-deltoids'], ['triceps']),
    E('croci-manubri', 'Croci con manubri', 'Petto', 'peso', 'Dumbbell_Flyes', ['chest'], ['front-deltoids']),
    E('pectoral-machine', 'Pectoral machine', 'Petto', 'peso', 'Butterfly', ['chest'], ['front-deltoids']),
    // Dorso
    E('lat-machine', 'Lat machine', 'Dorso', 'peso', 'Wide-Grip_Lat_Pulldown', ['upper-back'], ['biceps', 'back-deltoids'], 'Busto quasi verticale, cosce bloccate sotto i rulli.'),
    E('lat-machine-stretta', 'Lat machine presa stretta', 'Dorso', 'peso', 'Close-Grip_Front_Lat_Pulldown', ['upper-back'], ['biceps', 'back-deltoids']),
    E('lat-machine-inversa', 'Lat machine presa inversa', 'Dorso', 'peso', 'Underhand_Cable_Pulldowns', ['upper-back'], ['biceps']),
    E('rematore-petto-appoggiato', 'Rematore petto appoggiato', 'Dorso', 'peso', 'Lying_T-Bar_Row', ['upper-back'], ['biceps', 'back-deltoids', 'trapezius'], 'Petto sempre appoggiato al supporto.'),
    E('rematore-manubri-panca-inclinata', 'Rematore manubri su panca inclinata', 'Dorso', 'peso', 'Dumbbell_Incline_Row', ['upper-back'], ['biceps', 'back-deltoids']),
    E('row-machine', 'Row machine', 'Dorso', 'peso', 'Leverage_Iso_Row', ['upper-back'], ['biceps']),
    E('pulley-basso', 'Pulley basso', 'Dorso', 'peso', 'Seated_Cable_Rows', ['upper-back'], ['biceps', 'back-deltoids'], 'Busto fermo e dritto: non oscillare avanti e indietro.'),
    E('face-pull', 'Face pull', 'Dorso', 'peso', 'Face_Pull', ['back-deltoids'], ['trapezius', 'upper-back']),
    // Spalle
    E('shoulder-press-manubri', 'Shoulder press manubri (seduto)', 'Spalle', 'peso', 'Dumbbell_Shoulder_Press', ['front-deltoids'], ['triceps'], 'Schienale a 90°, schiena appoggiata. Se devi inarcare, il peso è troppo alto.'),
    E('shoulder-press-macchina', 'Shoulder press macchina', 'Spalle', 'peso', 'Leverage_Shoulder_Press', ['front-deltoids'], ['triceps']),
    E('alzate-laterali', 'Alzate laterali (seduto)', 'Spalle', 'peso', 'Seated_Side_Lateral_Raise', ['front-deltoids'], ['trapezius']),
    E('alzate-posteriori-macchina', 'Alzate posteriori alla macchina', 'Spalle', 'peso', 'Reverse_Machine_Flyes', ['back-deltoids'], ['trapezius', 'upper-back']),
    // Bicipiti
    E('curl-manubri', 'Curl manubri', 'Bicipiti', 'peso', 'Dumbbell_Bicep_Curl', ['biceps'], ['forearm'], 'Gomiti fermi, niente slancio con la schiena.'),
    E('curl-martello', 'Curl a martello', 'Bicipiti', 'peso', 'Hammer_Curls', ['biceps'], ['forearm']),
    E('curl-panca-inclinata', 'Curl su panca inclinata', 'Bicipiti', 'peso', 'Incline_Dumbbell_Curl', ['biceps'], []),
    E('curl-macchina', 'Curl alla macchina', 'Bicipiti', 'peso', 'Machine_Bicep_Curl', ['biceps'], []),
    E('curl-concentrato', 'Curl concentrato', 'Bicipiti', 'peso', 'Concentration_Curls', ['biceps'], ['forearm']),
    // Tricipiti
    E('pushdown-cavi', 'Pushdown tricipiti ai cavi', 'Tricipiti', 'peso', 'Triceps_Pushdown', ['triceps'], []),
    E('pushdown-corda', 'Pushdown con corda', 'Tricipiti', 'peso', 'Triceps_Pushdown_-_Rope_Attachment', ['triceps'], []),
    E('french-press-manubri', 'French press manubri (sdraiato)', 'Tricipiti', 'peso', 'Lying_Dumbbell_Tricep_Extension', ['triceps'], []),
    E('dip-macchina', 'Dip alla macchina', 'Tricipiti', 'peso', 'Dip_Machine', ['triceps'], ['chest', 'front-deltoids']),
    E('tricipiti-macchina', 'Tricipiti alla macchina', 'Tricipiti', 'peso', 'Machine_Triceps_Extension', ['triceps'], []),
    // Gambe e glutei
    E('leg-press', 'Leg press', 'Gambe', 'peso', 'Leg_Press', ['quadriceps', 'gluteal'], ['hamstring', 'calves'], 'Scendi solo finché il bacino resta appoggiato allo schienale. Niente ginocchia al petto.'),
    E('leg-extension', 'Leg extension', 'Gambe', 'peso', 'Leg_Extensions', ['quadriceps'], []),
    E('leg-curl-seduto', 'Leg curl da seduto', 'Gambe', 'peso', 'Seated_Leg_Curl', ['hamstring'], []),
    // Nella mappa d'origine i poligoni "abductors" (fronte) e "adductor" (retro) stanno entrambi
    // sull'interno coscia = adduttori. Gli abduttori (gluteo medio) sono resi con "gluteal".
    E('adductor-machine', 'Adductor machine', 'Gambe', 'peso', 'Thigh_Adductor', ['abductors', 'adductor'], []),
    E('abductor-machine', 'Abductor machine', 'Gambe', 'peso', 'Thigh_Abductor', ['gluteal'], []),
    E('calf-seduto', 'Calf seduto', 'Polpacci', 'peso', 'Seated_Calf_Raise', ['calves'], []),
    E('calf-leg-press', 'Calf alla leg press', 'Polpacci', 'peso', 'Calf_Press_On_The_Leg_Press_Machine', ['calves'], []),
    E('ponte-glutei', 'Ponte glutei', 'Glutei', 'corpo', 'Butt_Lift_Bridge', ['gluteal'], ['hamstring'], 'Sali solo fino ad allineare busto e cosce, senza inarcare.'),
    // Core (stabilità, senza flessioni ripetute del busto)
    E('curl-up-mcgill', 'Curl-up modificato (McGill)', 'Core', 'corpo', null, ['abs'], ['obliques'], 'Supino, una gamba piegata e una distesa, mani sotto la zona lombare. Solleva testa e spalle insieme senza piegare la schiena. Tieni 8–10 s.'),
    E('side-bridge', 'Side bridge (plank laterale)', 'Core', 'corpo', 'Side_Bridge', ['obliques'], ['abs', 'front-deltoids'], 'Prima sulle ginocchia, poi sui piedi. Tieni 8–10 s per lato.'),
    E('bird-dog', 'Bird dog', 'Core', 'corpo', null, ['lower-back', 'gluteal'], ['back-deltoids', 'hamstring'], 'A quattro zampe, estendi braccio e gamba opposti con la schiena ferma. Tieni 8–10 s per lato.'),
    E('plank', 'Plank', 'Core', 'tempo', 'Plank', ['abs'], ['obliques', 'front-deltoids'], 'Bacino in linea, senza far cedere la zona lombare.'),
    E('dead-bug', 'Dead bug', 'Core', 'corpo', 'Dead_Bug', ['abs'], ['obliques']),
    E('pallof-press', 'Pallof press', 'Core', 'corpo', 'Pallof_Press', ['obliques', 'abs'], [], 'Antirotazione: il busto non deve girare.'),
    // Cardio (basso impatto)
    E('ellittica', 'Ellittica', 'Cardio', 'cardio', 'Elliptical_Trainer', ['quadriceps', 'gluteal'], ['hamstring', 'calves'], 'Busto dritto, senza ingobbirti sulle maniglie.'),
    E('cyclette-reclinata', 'Cyclette reclinata', 'Cardio', 'cardio', 'Recumbent_Bike', ['quadriceps'], ['hamstring', 'calves']),
    E('cyclette', 'Cyclette', 'Cardio', 'cardio', 'Bicycling_Stationary', ['quadriceps'], ['hamstring', 'calves']),
    E('tapis-roulant-camminata', 'Camminata su tapis roulant', 'Cardio', 'cardio', 'Walking_Treadmill', ['quadriceps'], ['calves', 'gluteal'])
  ];

  const GROUPS = ['Petto', 'Dorso', 'Spalle', 'Bicipiti', 'Tricipiti', 'Gambe', 'Glutei', 'Polpacci', 'Core', 'Cardio'];
  const TYPES = { peso: 'Pesi', corpo: 'Corpo libero', tempo: 'A tempo', cardio: 'Cardio' };
  const imgUrls = ex => ex && ex.img ? [IMG_BASE + ex.img + '/0.jpg', IMG_BASE + ex.img + '/1.jpg'] : [];

  for (const e of LIBRARY) if (PHOTO_WARN[e.id]) e.warn = PHOTO_WARN[e.id];

  const X = { IMG_BASE, LIBRARY, GROUPS, TYPES, imgUrls };
  if (typeof module !== 'undefined' && module.exports) module.exports = X; else root.Exercises = X;
})(this);
