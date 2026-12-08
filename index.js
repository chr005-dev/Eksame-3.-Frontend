const PARKING_CONFIG = {
  apiUrl: 'https://localhost:7054/Parking',
  pollInterval: 5000,
  requestTimeout: 8000,
};

const authUrl = "https://localhost:7054/api/Auth/login";

const PARKING_ROWS = [
  { key: 'row-top', label: 'Plads 1 til 9', numbers: [1, 2, 3, 4, 5, 6, 7, 8, 9] },
  { key: 'row-middle-top', label: 'Plads 10 til 18', numbers: [10, 11, 12, 13, 14, 15, 16, 17, 18] },
  { key: 'row-middle-bottom', label: 'Plads 19 til 27', numbers: [19, 20, 21, 22, 23, 24, 25, 26, 27] },
  { key: 'row-right', label: 'Plads 28 til 33', numbers: [28, 29, 30, 31, 32, 33] },
  { key: 'row-bottom-left', label: 'Plads 34 til 39', numbers: [34, 35, 36, 37, 38, 39] },
  { key: 'row-bottom-right', label: 'Plads 41 til 45', numbers: [41, 42, 43, 44, 45] },
];
const SPACE_NUMBERS = PARKING_ROWS.flatMap((row) => row.numbers);
const PARKING_TYPES = new Map([
  ['normal', { label: 'Normal', icon: 'P' }],
  ['el', { label: 'Elbil', icon: '⚡︎' }],
  ['handicappet', { label: 'Handicap', icon: '♿︎' }],
]);

function emptySpaces() {
  return SPACE_NUMBERS.map((spaceNumber) => ({
    spaceNumber, typeLabel: null, typeIcon: null, lastSensorLog: null, status: 'unknown',
  }));
}

function normalizeSpaces(records) {
  if (!Array.isArray(records)) throw new Error('Ugyldigt API-svar');
  const byNumber = new Map();
  records.forEach((record) => {
    if (!record || typeof record !== 'object') throw new Error('Ugyldig parkeringsplads');
    const spaceNumber = Number(record.spaceNumber ?? record.id);
    if (!Number.isSafeInteger(spaceNumber) || spaceNumber < 1) return;
    if (byNumber.has(spaceNumber)) throw new Error('Dubleret parkeringsplads');
    const type = PARKING_TYPES.get(record.type);
    byNumber.set(spaceNumber, {
      spaceNumber,
      typeLabel: type?.label ?? 'Ukendt type',
      typeIcon: type?.icon ?? '?',
      lastSensorLog: record.lastSensorLog ?? null,
      status: record.isOccupied === true ? 'occupied' : record.isOccupied === false ? 'available' : 'unknown',
    });
  });
  const mapSpaces = emptySpaces().map((space) => byNumber.get(space.spaceNumber) || space);
  const extraSpaces = [...byNumber.values()]
    .filter((space) => !SPACE_NUMBERS.includes(space.spaceNumber))
    .sort((a, b) => a.spaceNumber - b.spaceNumber);

  return [...mapSpaces, ...extraSpaces];
}

if (!window.Vue || !window.axios) {
  document.querySelector('#load-error').hidden = false;
} else {
  let pollTimer;
  let activeRequest;

  Vue.createApp({
    data() {
      return {
        rows: PARKING_ROWS,
        spaces: emptySpaces(),
        parkingTypes: [...PARKING_TYPES.values()],
        statusLabels: { available: 'Ledig', occupied: 'Optaget', unknown: 'Ukendt' },
        loading: false,
        auth: { username: "", password: "" },
        loggedIn: false,
        authMessage: null,
        jwtToken: null,
        role: null
      };
    },
    computed: {
      spacesByNumber() { return Object.fromEntries(this.spaces.map((space) => [space.spaceNumber, space])); },
      extraSpaces() { return this.spaces.filter((space) => !SPACE_NUMBERS.includes(space.spaceNumber)); },
    },
    methods: {
      spaceLabel(space) {
        return ['Plads ' + space.spaceNumber, space.typeLabel, this.statusLabels[space.status]]
          .filter(Boolean)
          .join(', ');
      },
      async fetchSpaces() {
        if (this.loading) return;
        const controller = new AbortController();
        activeRequest = controller;
        this.loading = true;
        try {
          const response = await axios.get(PARKING_CONFIG.apiUrl, {
            timeout: PARKING_CONFIG.requestTimeout,
            signal: controller.signal,
            headers: { Accept: 'application/json' },
          });
          if (!controller.signal.aborted) this.spaces = normalizeSpaces(response.data);
        } catch {
          if (!controller.signal.aborted) this.spaces = emptySpaces();
        } finally {
          activeRequest = null;
          this.loading = false;
        }
      },
      login() {
        axios.post(authUrl, this.auth)
          .then(response => {
            this.jwtToken = response.data.token;
            this.role = response.data.role;
            this.loggedIn = true;
            this.authMessage = "Authentication successful";
            sessionStorage.setItem("adminToken", response.data.token);
            window.location.replace("admin.html");
          }).catch(ex => {
              if (ex.response?.status === 401) {
                  this.authMessage = "Forkert brugernavn eller adgangskode";
              } else {
                  this.authMessage = "Der opstod en teknisk fejl. Prøv igen senere.";
              }
          });
        },

      updateAdminNavigation(event) {
        if (event && !event.persisted) return;

        const hasAdminSession = Boolean(sessionStorage.getItem("adminToken"));
        const adminLink = document.getElementById("admin-navigation-link");

        if (adminLink) {
          adminLink.href = hasAdminSession ? "admin.html" : "login.html";
          adminLink.textContent = hasAdminSession ? "Administration" : "Log ind";
        } else if (hasAdminSession && this.$el.querySelector("#loginButton")) {
          window.location.replace("admin.html");
        }
      },
    },
    mounted() {
      this.updateAdminNavigation();
      window.addEventListener("pageshow", this.updateAdminNavigation);
      this.fetchSpaces();
      pollTimer = window.setInterval(() => this.fetchSpaces(), PARKING_CONFIG.pollInterval);
    },
    beforeUnmount() {
      window.removeEventListener("pageshow", this.updateAdminNavigation);
      window.clearInterval(pollTimer);
      activeRequest?.abort();
    },
  }).mount('#app');
}
