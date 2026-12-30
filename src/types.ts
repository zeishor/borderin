export type Moneda = 'RON' | 'EUR' | 'GBP' | 'CHF';
export type Directie = 'dus' | 'retur';
export type StarePlata = 'de_incasat' | 'achitat';

export interface Telefon {
  numar: string;
  eticheta?: string;
}

/** O plată primită de la client. */
export interface Incasat {
  suma: number;
  moneda: Moneda;
  /** Transfer pe Revolut: banii nu sunt la șofer, deci nu intră în decont. */
  revolut?: boolean;
  /** Poza dovezii transferului (data URL, micșorată). */
  dovada?: string;
  /** Cât din prețul rezervării acoperă plata (0–1). Lipsă = tot prețul. Se calculează când o treci, cu cursurile de atunci. */
  acopera?: number;
}

/** Sumă restantă pe lângă preț (ex. „încă 50 euro restanți"), de încasat separat. */
export interface ExtraPlata {
  suma: number;
  moneda: Moneda;
  /** Cum a fost numită în mesaj: „restanță", „în plus" etc. */
  nota?: string;
  incasat?: Incasat;
}

export interface Plata {
  stare: StarePlata;
  /** Plata anulată de șofer: pasagerul nu mai datorează nimic șoferului (greșeala dispecerului sau plătit în alt mod). */
  anulata?: { motiv: 'nu_datoreaza' | 'platit_altfel' };
  /** Cum s-a plătit / se plătește: cash, OP, bancă, factură etc. */
  metoda?: string;
  suma?: number;
  moneda: Moneda;
  /** Prețul așa cum e scris în mesaj, ex. „40 euro / 220 lei". */
  notaPret?: string;
  /** Ce a plătit efectiv clientul (ex. alege lei în loc de euro), în mână sau pe Revolut. Format vechi: o singură plată; vezi `incasari`. */
  incasat?: Incasat;
  /** Plățile primite, una sau mai multe (cash, Revolut, parțiale, în monede diferite). */
  incasari?: Incasat[];
  /** Cât a rămas de plătit la firmă (client vechi): nu mai e de încasat de șofer. */
  datorie?: { suma: number; moneda: Moneda };
  /** Sume restante peste preț, fiecare cu încasarea ei. */
  extra?: ExtraPlata[];
}

/** Ultima contactare a pasagerului. WhatsApp = ai deschis conversația din aplicație. */
export interface MesajSablon {
  id: string;
  titlu: string;
  text: string;
}

export interface Contact {
  la: number;
  canal: 'whatsapp' | 'telefon' | 'manual';
}

export interface Rezervare {
  id: string;
  cursaId: string;
  creat: number;
  modificat: number;
  directie: Directie;
  nume: string;
  telefoane: Telefon[];
  pasageri: number;
  /** Adresele pe pasager (unul pe loc, gol = ca prima completată): preluarea la dus, lăsarea la retur. Dacă sunt completate, câmpul de preluare/lăsare e derivat din ele și planul de rută le folosește. */
  adresePasageri?: string[];
  /** HH:MM — ora zborului sau a preluării, cum scrie în mesaj. */
  ora?: string;
  /** Codul zborului (ex. FR5249, W6 2289), pentru urmărirea întârzierilor. */
  zbor?: string;
  /** Codul a fost găsit automat în tabla de sosiri (după oraș și oră), nu scris de tine. */
  zborDedus?: boolean;
  /** Codul găsit automat e doar probabil (singurul zbor din zonă, dar ora diferă mult de cea din rezervare): de verificat. */
  zborIncert?: boolean;
  /** Zboruri care aterizează în jurul orei rezervării (de la orice aeroport), găsite de script când codul nu s-a putut deduce; de ales manual. */
  /** Ce a făcut scriptul cu căutarea codului (afișat sub câmpul de cod, ca să se vadă de ce lipsește). */
  zborCautare?: string;
  /** Ultima stare a zborului primită de la script, păstrată ca chipul și ora să rămână colorate și când scriptul nu mai răspunde sau zborul a ieșit din urmărire. */
  zborInfo?: { id: string; status: string; plecat: boolean; programat?: string; estimat?: string; intarziere?: number; sursa: string };
  zborSugestii?: { zbor: string; de: string; programat?: string; diferenta: number; oras?: boolean }[];
  /** Ora programată a zborului găsit automat, HH:MM (ora Budapestei), dacă diferă de ora din rezervare. */
  zborOraProgramata?: string;
  /** Orașul/aeroportul zborului, cum scrie în mesaj (ex. Cagliari, STR, BRISTOL). La dus e destinația zborului. */
  orasZbor?: string;
  preluare?: string;
  lasare?: string;
  observatii?: string;
  /** Etichetă brută din mesaj (ex. „PRIVAT", sursa), afișată ca atare. */
  eticheta?: string;
  plata: Plata;
  textOriginal?: string;
  contactat?: Contact;
  /** Când l-ai preluat (ms). Doar pentru rezervările de la dus, cu plan de preluare. */
  preluat?: number;
}

export interface Masina {
  id: string;
  nume: string;
  locuri: number;
}

export interface Punct {
  lat: number;
  lon: number;
}

export interface OprirePlan {
  /** Adresa normalizată; leagă oprirea de duratele din plan. */
  cheie: string;
  adresa: string;
  nume: string[];
  telefon?: string;
  pasageri: number;
  punct?: Punct;
  /** Punctul e doar centrul localității sau o potrivire nesigură. */
  aprox?: boolean;
  /** Ce a găsit serviciul de hărți pentru adresă. */
  gasit?: string;
  /** Poziția a fost aleasă de șofer (dintre rezultate sau din coordonate), nu găsită automat. */
  ales?: boolean;
  /** Doar la adresele de destinație (hotel, adresă în loc de aeroport): ora la care pasagerul vrea să ajungă acolo, HH:MM ora Ungariei. */
  ora?: string;
}

/** Ordinea de lăsare la retur: de la aeroportul din Budapesta, prin toate adresele, până acasă. */
export interface PlanRetur {
  opriri: OprirePlan[];
  /** Minute între puncte, cheie „de>la". */
  durate: Record<string, number>;
  estimat: boolean;
  sursa?: 'tomtom' | 'ors' | 'mapbox';
  /** Ce nu a mers la serviciile de rute și s-a ocolit (cotă epuizată, eroare). */
  avertizari?: string[];
}

/** Planul de preluare al unei curse de dus. Opririle sunt în ordinea în care se fac. */
export interface PlanPreluare {
  opriri: OprirePlan[];
  /** Minute între puncte, cheie „de>la". */
  durate: Record<string, number>;
  /** Minute scrise de șofer; au prioritate. */
  corectii: Record<string, number>;
  /** HH:MM, când pleci de acasă, ales de șofer. Lipsă = calculată înapoi, de la zbor. */
  plecare?: string;
  /** HH:MM, ora primului zbor scrisă de șofer când rezervările nu o au. */
  zbor?: string;
  /** Adresele de lăsare la dus care nu sunt aeroportul (hotel, adresă): ele se vizitează după graniță, înainte sau după aeroport. */
  destinatii?: OprirePlan[];
  /** Adevărat = aeroportul se face înainte de adrese; lipsă/fals = adresele înainte de aeroport. */
  adreseDupaAeroport?: boolean;
  /** Ora la care vrei să ajungi la o adresă (cheia adresei → HH:MM, ora Ungariei); are prioritate față de ora din rezervare. */
  sosiri?: Record<string, string>;
  /** Duratele sunt estimate din distanțe, fără serviciul de rute. */
  estimat: boolean;
  /** Serviciul care a dat adresele și duratele. */
  sursa?: 'tomtom' | 'ors' | 'mapbox';
  /** Ce nu a mers la serviciile de rute și s-a ocolit (cotă epuizată, eroare). */
  avertizari?: string[];
  /** Punctele fixe ale traseului, ca să se poată recalcula duratele fără a căuta din nou adresele. */
  start?: Punct;
  granita?: Punct;
  /** Duratele obișnuite (fără trafic prezis și meteo) între toate perechile; baza de la care se recalculează. */
  baza?: Record<string, number>;
  /** Per porțiune (cheia de>la): ce a adăugat meteo și cât ar fi durat fără el. */
  meteo?: Record<string, { factor: number; motiv: string; normal: number }>;
  /** Duratele sunt prezise pentru ora fiecărei porțiuni (trafic istoric) sau live pentru cele deja începute. */
  traficPrezis?: boolean;
  startAprox?: boolean;
  startGasit?: string;
}

export interface Cursa {
  id: string;
  creat: number;
  modificat: number;
  /** YYYY-MM-DD */
  data: string;
  destinatie: string;
  masinaId?: string;
  /** HH:MM, plecarea din Timișoara stabilită de dispecer. */
  plecare?: string;
  /** HH:MM, ora retur de la destinație. */
  retur?: string;
  note?: string;
  plan?: PlanPreluare;
  /** Ordinea cea mai rapidă de lăsare la retur. */
  planRetur?: PlanRetur;
  /** Când a închis șoferul cursa de mână (ms), ex. s-a întors gol. Lipsă = starea se deduce din ore. */
  inchisa?: number;
  /** De câte ori a fost spălată mașina în această cursă. */
  spalari?: number;
  /** Suma pentru șofer, în lei: din lista de prețuri sau scrisă manual. */
  sumaSofer?: number;
  /** De unde vine suma („Șilagiu → Buziaș"), „manual" sau „Preț lipsă: …". */
  sumaSursa?: string;
  /** Marcat de șofer: cursa nu are bilet de parcare (de ex. la departures). Doar informativ, nu blochează decontul. */
  faraBilet?: boolean;
  /** Cursă locală: din localitate marcată locală sau bifată de șofer. */
  locala?: boolean;
}

/** Monedele cu curs de schimb față de leu (RON are cursul 1). */
export type MonedaCurs = 'EUR' | 'GBP' | 'CHF' | 'HUF';
/** Cât valorează 1 unitate din monedă, în lei. */
export type Cursuri = Partial<Record<MonedaCurs, number>>;

/**
 * O localitate cu preț. Mamă: are `sumaRon` (suma pe cursă, în lei). Limitrofă: are `mamaId` și ia suma mamei.
 */
export interface Localitate {
  id: string;
  nume: string;
  mamaId?: string;
  sumaRon?: number;
  /** Mamă „locală" (ex. Arad): cursele ei pot fi incluse în salariu, în limita setată pe lună. */
  locala?: boolean;
}

export interface Setari {
  /** Peste această durată totală cursa e „extra". */
  pragExtraOre: number;
  /** Durata drumului destinație → Timișoara. */
  drumInapoiOre: number;
  /** Cu câte ore înainte de decolare trebuie să fie pasagerul la aeroport. */
  oreInainteZbor: number;
  /** Cu câte ore e Ungaria în urma României (ora zborului e locală, în Ungaria). */
  diferentaFusOre: number;
  /** Durata drumului Timișoara → aeroportul de la destinație. */
  drumDusOre: number;
  /** Adresa de unde pleci. */
  adresaPornire: string;
  /** Planul de preluare pornește din locația curentă (implicit da); dezactivat, pornește din adresa de mai sus. */
  pornireDinLocatie?: boolean;
  /** De unde pornește ordinea de retur: aeroportul din Budapesta (implicit), locația curentă sau o adresă fixă. */
  pornireRetur?: 'aeroport' | 'locatie' | 'adresa';
  /** Adresa fixă de plecare la retur, când `pornireRetur` e „adresa”. */
  adresaPornireRetur?: string;
  /** Localitatea punctului de trecere a graniței. */
  punctGranita: string;
  /** Minute petrecute la fiecare preluare. */
  minutePreluare: number;
  /** Minute de așteptare la graniță. */
  minuteGranita: number;
  /** Cheia gratuită openrouteservice. Rămâne pe telefon (nu intră în backup). */
  orsCheie: string;
  /** Cheia Mapbox (gratuită până la 100.000 de elemente/cereri pe lună): durate fără oră și, la nevoie, cu trafic prezis. Rămâne pe telefon (nu intră în backup). */
  mapboxCheie?: string;
  /** Cum apari în lista zilnică a dispecerului (ex. „Bogdan 2”). */
  numeLista?: string;
  /** Adresa scriptului care citește WhatsApp (implicit http://127.0.0.1:8787) și tokenul lui. Tokenul nu intră în backup. */
  waUrl?: string;
  waToken?: string;
  /** Numele contului Borderin în care e intrat dispozitivul (sincronizare cu serverul). Doar local, nu se sincronizează. */
  contNume?: string;
  /** Cheile pentru urmărirea zborurilor (AeroDataBox prin RapidAPI, AviationStack): aplicația le dă scriptului de pe telefon. Nu intră în backup. */
  aerodataboxCheie?: string;
  aviationstackCheie?: string;
  /** Cheia TomTom (gratuită): adrese mai bune și durate cu trafic. Dacă există, are prioritate față de openrouteservice. */
  tomtomCheie: string;
  /** Pozițiile alese de șofer pentru adrese greu de găsit, după adresa normalizată: se refolosesc la orice cursă. */
  pozitiiAdrese?: Record<string, { lat: number; lon: number; eticheta?: string }>;
  /** Ține cont de prognoza meteo la durata drumurilor. */
  meteoActiv: boolean;
  /** Cât de prudent estimezi vremea: 0.5 relaxat, 1 normal, 1.5 foarte prudent. */
  meteoPrudenta: number;
  /** Cât se decontează pentru o spălare a mașinii mici (până la 4 locuri), în RON. */
  spalatorieMicaRon: number;
  /** Cât se decontează pentru o spălare a mașinii mari (peste 4 locuri), în RON. */
  spalatorieMareRon: number;
  /** Cursuri de schimb: 1 EUR = x lei etc. Lipsa unui curs înseamnă „necunoscut". */
  cursuri: Cursuri;
  /** Cât ceri în lei pentru 1 € când mesajul are prețul doar în euro. 0 = fără variantă în lei. */
  leiPeEuroClient: number;
  /** Mesajele gata făcute către pasageri, alese din fereastra „Scrie". Variabilele {nume}, {adresa} etc. se completează din rezervare. */
  mesaje: MesajSablon[];
  /** Salariul de bază lunar, în lei. Nu se decontează, doar se afișează în rezumatul lunii. */
  salariuBazaRon: number;
  /** Câte curse locale pe lună sunt incluse în salariu și nu se decontează (primele din lună, după dată). */
  curseLocaleInclusePeLuna: number;
  /** Peste câte ore (de la primul pasager până la întoarcerea în Timișoara) cursa se plătește în plus. */
  extraDupaOre: number;
  /** Cât se plătește în plus, în lei, pentru o cursă care depășește pragul. 0 = fără sumă extra. */
  extraRon: number;
}

export type MonedaBilet = 'HUF' | 'EUR' | 'RON';

/** Bilet de aeroport (taxa de intrare la arrivals), cheltuială de decontat. */
export interface Bilet {
  id: string;
  cursaId: string;
  creat: number;
  modificat: number;
  suma?: number;
  moneda: MonedaBilet;
  /** YYYY-MM-DDTHH:MM */
  intrare?: string;
  /** YYYY-MM-DDTHH:MM */
  iesire?: string;
  numar?: string;
  foto?: Blob;
  /** Textul citit de OCR, păstrat pentru verificare. */
  textOcr?: string;
}

/** Cheltuială extra a șoferului la o cursă (taxă de drum, apă etc.), de decontat odată cu cursa. */
export interface Cheltuiala {
  id: string;
  cursaId: string;
  creat: number;
  modificat: number;
  descriere: string;
  suma: number;
  moneda: MonedaBilet;
  foto?: Blob;
}

/** Un decont: momentul în care șoferul a predat bani și/sau a decontat bilete la firmă. */
export interface Decont {
  id: string;
  creat: number;
  /** YYYY-MM-DD */
  data: string;
  /** Banii predați la firmă, pe monede. */
  predat: Record<Moneda, number>;
  /** Biletele decontate cu această ocazie. */
  bilete: string[];
  /** Cheltuielile extra decontate. */
  cheltuieli?: string[];
  /** Spălările decontate: câte, din ce cursă, și suma (RON) la prețul din momentul decontului. */
  spalatorii?: { cursaId: string; nr: number; suma: number }[];
  /** Cursele decontate, cu suma (lei) din momentul decontului. */
  curse?: { cursaId: string; suma: number }[];
  /** Cursurile (lei pentru 1 unitate) folosite la acest decont. */
  cursuri?: Cursuri;
  /** Banii păstrați de șofer la acest decont (pentru rest etc.), pe monede. Rămân de predat data viitoare. */
  pastrat?: Record<Moneda, number>;
  /** Rezultatul în lei: pozitiv = de primit de la firmă, negativ = de predat firmei. */
  soldRon?: number;
  note?: string;
  /** Ce s-a predat efectiv, pe monede, și ce mai avea șoferul de luat (lei). Lipsește la deconturile vechi. */
  rezultat?: { preda: Record<Moneda, number>; primeste: number };
}

/** Lista zilnică de desemnări (șofer, oră, mașină) pentru o zi. `id` = data zilei la care se referă lista (YYYY-MM-DD). */
export interface Desemnare {
  id: string;
  /** YYYY-MM-DD, ziua pentru care e lista (cea din ziua precedentă a mesajului). */
  data: string;
  /** Ultima versiune a listei, așa cum a scris-o dispecerul (se rescrie la modificări). */
  text: string;
  creat: number;
  modificat: number;
}
