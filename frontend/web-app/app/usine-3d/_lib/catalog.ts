// Catalogue des équipements : métadonnées statiques (nom, catégorie, rôle, connexions).
// L'état dynamique (vannes, pompes, capteurs, cuves) vient du store de simulation.

export type Category =
  | "Transport"
  | "Raccordement"
  | "Pompe"
  | "Vanne"
  | "Vanne de dérivation"
  | "Instrument"
  | "Capteur"
  | "Cuve"
  | "Échangeur"
  | "Conduite"
  | "Station MilkScan AI"
  | "Électronique"
  | "Utilité"
  | "Libération";

export interface EquipmentInfo {
  id: string;
  name: string;
  category: Category;
  stage: number; // 0..6
  description: string;
  role: string;
  inputs: string[];
  outputs: string[];
  sensors?: string[];
  valves?: string[]; // vannes liées (mises en évidence)
  pump?: string;
  valve?: string;
  tank?: string;
  station?: 1 | 2;
}

const E: EquipmentInfo[] = [
  // ── 1. Réception
  { id: "TRK-101", name: "Camion-citerne de collecte", category: "Transport", stage: 0, description: "Citerne isotherme inox de collecte du lait cru, 3 compartiments, vanne de vidange arrière.", role: "Livre le lot de lait cru (ferme, fournisseur, volume, identifiant de lot).", inputs: ["Collecte à la ferme"], outputs: ["HSE-101 flexible de dépotage"], sensors: ["TT-101"] },
  { id: "HSE-101", name: "Flexible de dépotage", category: "Raccordement", stage: 0, description: "Flexible alimentaire renforcé DN50 avec raccords rapides.", role: "Relie la vanne arrière du camion au raccord de dépotage.", inputs: ["TRK-101"], outputs: ["CNX-101"] },
  { id: "CNX-101", name: "Raccord de dépotage", category: "Raccordement", stage: 0, description: "Raccord rapide sanitaire sur potelet avec bouchon chaîné.", role: "Point de connexion fixe du flexible côté usine.", inputs: ["HSE-101"], outputs: ["V-101"], valves: ["V-101"] },
  { id: "V-101", name: "Vanne de dépotage", category: "Vanne", stage: 0, description: "Vanne papillon inox à actionneur pneumatique.", role: "Autorise le dépotage du camion vers la pompe de réception.", inputs: ["CNX-101"], outputs: ["P-101"], valve: "V-101" },
  { id: "P-101", name: "Pompe de réception", category: "Pompe", stage: 0, description: "Pompe centrifuge sanitaire, moteur 5,5 kW (simulé).", role: "Transfère le lait du camion vers le tank de réception.", inputs: ["V-101"], outputs: ["FT-101"], pump: "P-101" },
  { id: "FT-101", name: "Débitmètre de réception", category: "Instrument", stage: 0, description: "Débitmètre électromagnétique en ligne avec afficheur local.", role: "Mesure le débit et totalise le volume réceptionné.", inputs: ["P-101"], outputs: ["L-101"], sensors: ["FT-101"] },
  { id: "L-101", name: "Conduite de transfert réception", category: "Conduite", stage: 0, description: "Tuyauterie inox 316L DN50 sur supports.", role: "Achemine le lait cru vers TK-101.", inputs: ["FT-101"], outputs: ["V-102", "TK-101"], valves: ["V-102"] },
  { id: "V-102", name: "Vanne d'entrée TK-101", category: "Vanne", stage: 0, description: "Vanne papillon pneumatique.", role: "Isole l'entrée du tank de réception.", inputs: ["L-101"], outputs: ["TK-101"], valve: "V-102" },
  { id: "TK-101", name: "Tank de réception", category: "Cuve", stage: 0, description: "Tank vertical inox 5 000 L, fond conique, trou d'homme, sonde de niveau radar.", role: "Tampon de réception du lot avant dépistage.", inputs: ["V-102"], outputs: ["V-103"], valves: ["V-102", "V-103"], sensors: ["LT-101"], tank: "TK-101" },
  { id: "V-103", name: "Vanne de sortie TK-101", category: "Vanne", stage: 0, description: "Vanne papillon pneumatique en fond de tank.", role: "Ouvre la vidange du tank vers la pompe de transfert.", inputs: ["TK-101"], outputs: ["P-102"], valve: "V-103" },
  { id: "P-102", name: "Pompe de transfert", category: "Pompe", stage: 1, description: "Pompe centrifuge sanitaire.", role: "Transfère le lot vers la pasteurisation ou la quarantaine selon le routage.", inputs: ["V-103"], outputs: ["V-203", "V-204"], pump: "P-102" },

  // ── 2. Station MilkScan 1
  { id: "ST-201", name: "Station MilkScan AI 1 — dépistage lait cru", category: "Station MilkScan AI", stage: 1, description: "Skid de mesure : chambre d'échantillon, capteurs pH / CE / turbidité / température, ESP32, écran et voyants.", role: "Dépistage INDICATIF du lait cru avant pasteurisation (règle de démonstration configurable). Ne remplace pas l'analyse de laboratoire.", inputs: ["SV-201 (prélèvement)"], outputs: ["Décision → V-203 / V-204"], sensors: ["AT-201", "AT-202", "AT-202C", "AT-203", "TT-201"], valves: ["SV-201", "V-203", "V-204"], station: 1 },
  { id: "ESP-201", name: "Carte ESP32 (station 1)", category: "Électronique", stage: 1, description: "Microcontrôleur ESP32 : acquisition analogique (pH, CE, turbidité) et 1-Wire (DS18B20), envoi Wi-Fi.", role: "Numérise les capteurs et transmet les mesures à MilkScan AI.", inputs: ["AT-201", "AT-202", "AT-203", "TT-201"], outputs: ["HMI-201", "API MilkScan"], sensors: ["AT-201", "AT-202", "AT-203", "TT-201"], station: 1 },
  { id: "AT-201", name: "Sonde pH SEN0161", category: "Capteur", stage: 1, description: "Électrode pH DFRobot SEN0161 (analogique).", role: "Mesure le pH de l'échantillon.", inputs: ["CH-201"], outputs: ["ESP-201"], sensors: ["AT-201"], station: 1 },
  { id: "AT-202", name: "Sonde de conductivité DFR0300", category: "Capteur", stage: 1, description: "Capteur de conductivité DFRobot DFR0300 (K=1).", role: "Mesure la conductivité ; normalisée à 25 °C : EC25 = EC / (1 + 0,02·(T − 25)).", inputs: ["CH-201"], outputs: ["ESP-201"], sensors: ["AT-202", "AT-202C"], station: 1 },
  { id: "AT-203", name: "Capteur de turbidité SEN0189", category: "Capteur", stage: 1, description: "Capteur optique de turbidité DFRobot SEN0189 (sortie tension).", role: "Indicateur optique — INDICATIF, non utilisé dans la décision (saturation dans le lait).", inputs: ["CH-201"], outputs: ["ESP-201"], sensors: ["AT-203"], station: 1 },
  { id: "TT-201", name: "Sonde DS18B20", category: "Capteur", stage: 1, description: "Sonde de température numérique étanche DS18B20.", role: "Mesure la température (compensation de la conductivité).", inputs: ["CH-201"], outputs: ["ESP-201"], sensors: ["TT-201"], station: 1 },
  { id: "CH-201", name: "Chambre d'échantillon (station 1)", category: "Station MilkScan AI", stage: 1, description: "Cellule transparente avec entrée/sortie d'échantillon et 4 piquages capteurs.", role: "Contient l'échantillon pendant la mesure.", inputs: ["SV-201"], outputs: ["Retour échantillon"], sensors: ["AT-201", "AT-202", "AT-203", "TT-201"], valves: ["SV-201"], station: 1 },
  { id: "HMI-201", name: "Écran MilkScan (station 1)", category: "Station MilkScan AI", stage: 1, description: "Écran opérateur local.", role: "Affiche mesures (données simulées) et décision.", inputs: ["ESP-201"], outputs: ["Opérateur"], sensors: ["AT-201", "AT-202C", "TT-201"], station: 1 },
  { id: "LS-201", name: "Colonne lumineuse (station 1)", category: "Station MilkScan AI", stage: 1, description: "Voyants vert / orange / rouge.", role: "Vert = ACCEPTER, orange = EN ATTENTE, rouge = REJETER.", inputs: ["ESP-201"], outputs: ["Signalisation"], station: 1 },
  { id: "SV-201", name: "Vanne d'échantillonnage station 1", category: "Vanne", stage: 1, description: "Vanne de prélèvement aseptique.", role: "Dérive un échantillon de la ligne vers la chambre de mesure.", inputs: ["Ligne principale"], outputs: ["CH-201"], valve: "SV-201" },
  { id: "V-203", name: "Vanne de routage → pasteurisation", category: "Vanne", stage: 1, description: "Vanne papillon pneumatique.", role: "S'ouvre lorsque le lot est ACCEPTÉ.", inputs: ["P-102"], outputs: ["TK-301"], valve: "V-203" },
  { id: "V-204", name: "Vanne de routage → quarantaine", category: "Vanne", stage: 1, description: "Vanne papillon pneumatique.", role: "S'ouvre lorsque le lot est REJETÉ.", inputs: ["P-102"], outputs: ["TK-205"], valve: "V-204" },
  { id: "TK-205", name: "Cuve de quarantaine", category: "Cuve", stage: 1, description: "Cuve inox 4 000 L identifiée « QUARANTAINE ».", role: "Isole le lait rejeté (aucune remise en circuit).", inputs: ["V-204"], outputs: ["Élimination"], valves: ["V-204"], sensors: ["LT-205"], tank: "TK-205" },

  // ── 3. Pasteurisation
  { id: "TK-301", name: "Bac de lancement", category: "Cuve", stage: 2, description: "Bac tampon à niveau constant 400 L.", role: "Alimente la pompe ; reçoit le lait dérivé pour retraitement.", inputs: ["V-203", "L-304 (dérivation)"], outputs: ["V-301"], valves: ["V-203", "V-301"], sensors: ["LT-301"], tank: "TK-301" },
  { id: "V-301", name: "Vanne d'entrée alimentation", category: "Vanne", stage: 2, description: "Vanne papillon pneumatique.", role: "Ouvre l'alimentation du pasteurisateur.", inputs: ["TK-301"], outputs: ["P-301"], valve: "V-301" },
  { id: "P-301", name: "Pompe d'alimentation", category: "Pompe", stage: 2, description: "Pompe centrifuge à vitesse variable (débit réglable).", role: "Fixe le débit ⇒ temps de chambrage = volume chambreur / débit.", inputs: ["V-301"], outputs: ["FT-301"], pump: "P-301" },
  { id: "FT-301", name: "Débitmètre d'alimentation", category: "Instrument", stage: 2, description: "Débitmètre électromagnétique.", role: "Mesure le débit du pasteurisateur.", inputs: ["P-301"], outputs: ["PI-301"], sensors: ["FT-301"] },
  { id: "PI-301", name: "Manomètre de refoulement", category: "Instrument", stage: 2, description: "Manomètre à membrane sanitaire 0–6 bar.", role: "Surveille la pression côté produit.", inputs: ["FT-301"], outputs: ["E-301"], sensors: ["PI-301"] },
  { id: "E-301", name: "Échangeur à plaques (pasteurisateur)", category: "Échangeur", stage: 2, description: "Bâti, plaque de tête, plaque de serrage, barres porteuses, tirants, pack de plaques à joints : section chauffage + section refroidissement, circuits produit / fluide chauffant séparés.", role: "Chauffe le lait à la température de pasteurisation puis le refroidit.", inputs: ["Lait cru (PI-301)", "Eau chaude (TCV-310)", "Lait pasteurisé (FDV-301 AVANT)", "Eau de refroidissement (P-320)"], outputs: ["Lait chaud → HT-301", "Eau chaude → TK-310", "Lait refroidi → V-305", "Eau → CT-320"], sensors: ["TT-302", "TT-310", "TT-304", "TT-305"], valves: ["TCV-310", "FDV-301", "V-305"] },
  { id: "TK-310", name: "Ballon d'eau chaude", category: "Utilité", stage: 2, description: "Ballon calorifugé avec générateur d'eau chaude.", role: "Fournit le fluide chauffant (consigne réglable).", inputs: ["Générateur"], outputs: ["P-310"], sensors: ["TT-310"], tank: "TK-310", pump: "P-310" },
  { id: "P-310", name: "Pompe de circulation eau chaude", category: "Pompe", stage: 2, description: "Pompe centrifuge de circuit fermé.", role: "Fait circuler l'eau chaude dans la section chauffage.", inputs: ["TK-310"], outputs: ["TCV-310"], pump: "P-310" },
  { id: "TCV-310", name: "Vanne de régulation eau chaude", category: "Vanne", stage: 2, description: "Vanne de régulation à positionneur (régulation illustrative).", role: "Module le débit d'eau chaude pour tenir la consigne produit.", inputs: ["P-310"], outputs: ["E-301"], valve: "TCV-310" },
  { id: "TT-310", name: "Sonde eau chaude", category: "Capteur", stage: 2, description: "Pt100 en doigt de gant.", role: "Mesure la température du fluide chauffant.", inputs: ["TK-310"], outputs: ["Supervision"], sensors: ["TT-310"] },
  { id: "HT-301", name: "Chambreur (tube de maintien)", category: "Conduite", stage: 2, description: "Serpentin inox de 26 L à pente montante.", role: "Maintient le lait à température pendant le temps de chambrage requis.", inputs: ["E-301 section chauffage"], outputs: ["FDV-301"], sensors: ["TT-302", "TT-303", "HT-301"] },
  { id: "TT-302", name: "Sonde entrée chambreur", category: "Capteur", stage: 2, description: "Pt100 sanitaire.", role: "Température en entrée de chambreur.", inputs: ["HT-301"], outputs: ["Supervision"], sensors: ["TT-302"] },
  { id: "TT-303", name: "Sonde sortie chambreur (contrôle)", category: "Capteur", stage: 2, description: "Pt100 de contrôle — pilote la vanne de dérivation (logique simulée).", role: "Si T < T requise ⇒ dérivation automatique.", inputs: ["HT-301"], outputs: ["FDV-301"], sensors: ["TT-303", "HT-301"] },
  { id: "FDV-301", name: "Vanne de dérivation 3 voies", category: "Vanne de dérivation", stage: 2, description: "Vanne 3 voies à clapet, actionneur pneumatique à rappel par ressort (position de sécurité = DÉRIVATION), indicateur de position et boîtier de fins de course. Entrée : sortie chambreur. Sortie AVANT : section refroidissement. Sortie DÉRIVATION : retour au bac de lancement.", role: "Principe : tant que la température de sortie chambreur ET le temps de chambrage sont conformes, le lait passe AVANT ; sinon il est renvoyé au bac de lancement pour retraitement. Le passage AVANT manuel est verrouillé si non conforme.", inputs: ["HT-301 (sortie chambreur)"], outputs: ["AVANT → E-301 refroidissement", "DÉRIVATION → TK-301"], sensors: ["TT-303", "HT-301"], valve: "FDV-301" },
  { id: "L-304", name: "Conduite de dérivation", category: "Conduite", stage: 2, description: "Retour du lait non conforme.", role: "Ramène le lait dérivé vers le bac de lancement.", inputs: ["FDV-301"], outputs: ["TK-301"] },
  { id: "V-305", name: "Vanne de sortie section refroidissement", category: "Vanne", stage: 2, description: "Vanne papillon pneumatique.", role: "Sortie du lait pasteurisé refroidi.", inputs: ["E-301"], outputs: ["E-401"], valve: "V-305" },
  { id: "TT-304", name: "Sonde sortie section refroidissement", category: "Capteur", stage: 2, description: "Pt100.", role: "Température du lait après la section de refroidissement.", inputs: ["V-305"], outputs: ["Supervision"], sensors: ["TT-304"] },
  { id: "P-320", name: "Pompe eau de refroidissement", category: "Pompe", stage: 2, description: "Pompe centrifuge.", role: "Alimente la section refroidissement en eau.", inputs: ["CT-320"], outputs: ["E-301"], pump: "P-320" },
  { id: "CT-320", name: "Tour / bâche eau de refroidissement", category: "Utilité", stage: 2, description: "Bâche d'eau de refroidissement.", role: "Source et retour de l'eau de refroidissement.", inputs: ["Retour E-301"], outputs: ["P-320"], sensors: ["TT-305"] },
  { id: "TT-305", name: "Sonde retour eau de refroidissement", category: "Capteur", stage: 2, description: "Pt100.", role: "Température de l'eau en sortie d'échangeur.", inputs: ["E-301"], outputs: ["CT-320"], sensors: ["TT-305"] },

  // ── 4. Refroidissement
  { id: "E-401", name: "Refroidisseur à plaques", category: "Échangeur", stage: 3, description: "Échangeur compact lait / eau glacée.", role: "Abaisse le lait pasteurisé à ≤ T max de stockage.", inputs: ["V-305", "Eau glacée (P-401)"], outputs: ["TT-401", "Retour CH-401"], sensors: ["TT-401", "TT-402"], valves: ["V-401"] },
  { id: "CH-401", name: "Groupe d'eau glacée", category: "Utilité", stage: 3, description: "Groupe frigorifique avec ventilateurs.", role: "Produit l'eau glacée (~1,5 °C).", inputs: ["Retour E-401"], outputs: ["P-401"], sensors: ["TT-402"], pump: "P-401" },
  { id: "P-401", name: "Pompe eau glacée", category: "Pompe", stage: 3, description: "Pompe centrifuge.", role: "Circulation de l'eau glacée.", inputs: ["CH-401"], outputs: ["E-401"], pump: "P-401" },
  { id: "TT-401", name: "Sonde sortie refroidisseur", category: "Capteur", stage: 3, description: "Pt100 sanitaire.", role: "Autorise le transfert si T ≤ T max de stockage.", inputs: ["E-401"], outputs: ["V-401"], sensors: ["TT-401"] },
  { id: "TT-402", name: "Sonde eau glacée", category: "Capteur", stage: 3, description: "Pt100.", role: "Température d'eau glacée.", inputs: ["P-401"], outputs: ["E-401"], sensors: ["TT-402"] },
  { id: "V-401", name: "Vanne de transfert vers stockage", category: "Vanne", stage: 3, description: "Vanne papillon pneumatique.", role: "S'ouvre lorsque la température de sortie est conforme.", inputs: ["TT-401"], outputs: ["L-402"], valve: "V-401" },

  // ── 5. Stockage
  { id: "L-402", name: "Collecteur de stockage", category: "Conduite", stage: 4, description: "Collecteur inox desservant les 3 cuves.", role: "Distribue le lait vers la cuve de destination choisie.", inputs: ["V-401"], outputs: ["V-511", "V-521", "V-531"], valves: ["V-511", "V-521", "V-531"] },
  ...[1, 2, 3].flatMap((i) => [
    { id: `T-50${i}`, name: `Cuve de stockage T-50${i}`, category: "Cuve" as Category, stage: 4, description: "Cuve verticale inox 10 000 L, isolée, trou d'homme, agitateur, sondes de niveau et de température.", role: "Stocke un seul lot identifié (aucun mélange autorisé).", inputs: [`V-5${i}1`], outputs: [`V-5${i}2`], valves: [`V-5${i}1`, `V-5${i}2`], sensors: [`LT-50${i}`, `TT-50${i}`], tank: `T-50${i}` },
    { id: `V-5${i}1`, name: `Vanne d'entrée T-50${i}`, category: "Vanne" as Category, stage: 4, description: "Vanne papillon pneumatique.", role: `Ouvre le remplissage de T-50${i}.`, inputs: ["L-402"], outputs: [`T-50${i}`], valve: `V-5${i}1` },
    { id: `V-5${i}2`, name: `Vanne de sortie T-50${i}`, category: "Vanne" as Category, stage: 4, description: "Vanne papillon pneumatique en fond de cuve.", role: `Sortie / prélèvement de T-50${i}.`, inputs: [`T-50${i}`], outputs: ["Collecteur de sortie"], valve: `V-5${i}2` },
  ]),

  // ── 6. Station MilkScan 2
  { id: "SV-601", name: "Vanne d'échantillonnage station 2", category: "Vanne", stage: 5, description: "Vanne de prélèvement aseptique sur collecteur de sortie.", role: "Prélève un échantillon du lot stocké.", inputs: ["Collecteur de sortie"], outputs: ["L-601"], valve: "SV-601" },
  { id: "L-601", name: "Conduite d'échantillon", category: "Conduite", stage: 5, description: "Tube inox DN10.", role: "Achemine l'échantillon vers la chambre de mesure.", inputs: ["SV-601"], outputs: ["CH-601"] },
  { id: "ST-601", name: "Station MilkScan AI 2 — vérification post-procédé", category: "Station MilkScan AI", stage: 5, description: "Même instrumentation que la station 1, appliquée au lait pasteurisé stocké.", role: "Vérification post-procédé INDICATIVE. Ne remplace PAS l'analyse microbiologique de laboratoire : si une vérification labo est requise, le lot reste EN ATTENTE.", inputs: ["L-601"], outputs: ["Décision → REL-701"], sensors: ["AT-601", "AT-602", "AT-602C", "AT-603", "TT-601"], valves: ["SV-601"], station: 2 },
  { id: "ESP-601", name: "Carte ESP32 (station 2)", category: "Électronique", stage: 5, description: "Microcontrôleur ESP32.", role: "Acquisition et transmission des mesures post-procédé.", inputs: ["AT-601", "AT-602", "AT-603", "TT-601"], outputs: ["HMI-601"], sensors: ["AT-601", "AT-602", "AT-603", "TT-601"], station: 2 },
  { id: "AT-601", name: "Sonde pH SEN0161 (station 2)", category: "Capteur", stage: 5, description: "Électrode pH analogique.", role: "pH du lait pasteurisé.", inputs: ["CH-601"], outputs: ["ESP-601"], sensors: ["AT-601"], station: 2 },
  { id: "AT-602", name: "Sonde CE DFR0300 (station 2)", category: "Capteur", stage: 5, description: "Capteur de conductivité.", role: "Conductivité (normalisée 25 °C).", inputs: ["CH-601"], outputs: ["ESP-601"], sensors: ["AT-602", "AT-602C"], station: 2 },
  { id: "AT-603", name: "Turbidité SEN0189 (station 2)", category: "Capteur", stage: 5, description: "Capteur optique.", role: "Indicatif uniquement.", inputs: ["CH-601"], outputs: ["ESP-601"], sensors: ["AT-603"], station: 2 },
  { id: "TT-601", name: "DS18B20 (station 2)", category: "Capteur", stage: 5, description: "Sonde numérique.", role: "Température de l'échantillon.", inputs: ["CH-601"], outputs: ["ESP-601"], sensors: ["TT-601"], station: 2 },
  { id: "CH-601", name: "Chambre d'échantillon (station 2)", category: "Station MilkScan AI", stage: 5, description: "Cellule de mesure transparente.", role: "Contient l'échantillon post-procédé.", inputs: ["L-601"], outputs: ["Retour"], valves: ["SV-601"], station: 2 },
  { id: "HMI-601", name: "Écran MilkScan (station 2)", category: "Station MilkScan AI", stage: 5, description: "Écran opérateur.", role: "Affiche la vérification post-procédé.", inputs: ["ESP-601"], outputs: ["Opérateur"], sensors: ["AT-601", "AT-602C", "TT-601"], station: 2 },
  { id: "LS-601", name: "Colonne lumineuse (station 2)", category: "Station MilkScan AI", stage: 5, description: "Voyants vert / orange / rouge.", role: "Vert = CONFORME, orange = VÉRIF. LABO, rouge = NON CONFORME.", inputs: ["ESP-601"], outputs: ["Signalisation"], station: 2 },

  // ── 7. Libération
  { id: "REL-701", name: "Poste de libération des lots", category: "Libération", stage: 6, description: "Pupitre qualité : synthèse de traçabilité et décision de libération.", role: "LIBÉRÉ uniquement si toutes les exigences sont satisfaites ; sinon EN ATTENTE ou REJETÉ.", inputs: ["Dossier de lot complet"], outputs: ["GATE-701 (expédition)"] },
  { id: "GATE-701", name: "Barrière du quai d'expédition", category: "Libération", stage: 6, description: "Barrière levante motorisée (simulée).", role: "Se lève uniquement pour un lot LIBÉRÉ.", inputs: ["REL-701"], outputs: ["Expédition"] },
];

export const CATALOG: Record<string, EquipmentInfo> = Object.fromEntries(E.map((e) => [e.id, e]));

export interface CameraPreset {
  key: string;
  label: string;
  position: [number, number, number];
  target: [number, number, number];
}

export const CAMERA_PRESETS: CameraPreset[] = [
  { key: "usine", label: "Usine complète", position: [-4, 47, 64], target: [-4, 0, -1.5] },
  { key: "reception", label: "Réception", position: [-30, 12, 22], target: [-42, 1.5, 2] },
  { key: "station1", label: "Station MilkScan 1", position: [-30.5, 4.2, 5.8], target: [-26.6, 1.2, 0.8] },
  { key: "echangeur", label: "Échangeur à plaques", position: [-4, 6, 8.5], target: [-8.5, 1.4, -1.8] },
  { key: "derivation", label: "Vanne de dérivation", position: [2.6, 3.2, 7.4], target: [0, 1.7, 3.4] },
  { key: "refroidissement", label: "Refroidissement", position: [15, 7, 7], target: [9, 1.4, -2.5] },
  { key: "stockage", label: "Stockage", position: [25, 11, 15], target: [25, 3, -6] },
  { key: "station2", label: "Station MilkScan 2", position: [41.5, 5, -2.5], target: [37.8, 1.2, -7.7] },
  { key: "liberation", label: "Libération", position: [50, 7, 8], target: [45, 1.5, -1.5] },
];
