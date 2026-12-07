const CREATE_PARKING_URL = "https://localhost:7054/Parking";
const PARKING_TYPES = [
  { value: "normal", label: "Normal", description: "En almindelig parkeringsplads." },
  { value: "el", label: "El", description: "En parkeringsplads til elbiler." },
  { value: "handicappet", label: "Handicap", description: "En parkeringsplads til handicapparkering." }
];

if (!sessionStorage.getItem("adminToken")) {
  window.location.replace("login.html");
} else if (!window.Vue || !window.axios) {
  document.getElementById("create-load-error").hidden = false;
} else {
  Vue.createApp({
    data() {
      return {
        types: PARKING_TYPES,
        selectedType: "",
        spaceNumber: "",
        saving: false,
        forbidden: false,
        error: "",
        createdSpace: null
      };
    },
    computed: {
      createdTypeLabel() {
        return this.types.find(type => type.value === this.createdSpace?.type)?.label || "Ukendt";
      }
    },
    methods: {
      async createSpace() {
        if (this.saving || this.forbidden || this.createdSpace) return;

        const token = sessionStorage.getItem("adminToken");
        if (!token) {
          window.location.replace("login.html");
          return;
        }

        this.error = "";
        if (!Number.isInteger(this.spaceNumber) || this.spaceNumber < 1 || this.spaceNumber > 2_147_483_647) {
          this.error = "Indtast et gyldigt pladsnummer.";
          return;
        }

        if (!this.types.some(type => type.value === this.selectedType)) {
          this.error = "Vælg en pladstype, før du opretter parkeringspladsen.";
          return;
        }

        this.saving = true;
        try {
          const response = await axios.post(
            CREATE_PARKING_URL,
            { type: this.selectedType, spaceNumber: this.spaceNumber },
            { timeout: 8000, headers: { Authorization: `Bearer ${token}` } }
          );

          if (!Number.isInteger(response.data?.id) || response.data.id <= 0
            || response.data.spaceNumber !== this.spaceNumber
            || !this.types.some(type => type.value === response.data.type)) {
            throw new Error("Ugyldigt svar fra API'et");
          }

          this.createdSpace = response.data;
        } catch (error) {
          const status = error.response?.status;
          if (status === 401) {
            sessionStorage.removeItem("adminToken");
            window.location.replace("login.html");
          } else if (status === 403) {
            this.forbidden = true;
            this.error = "Du har ikke administratoradgang til at oprette parkeringspladser.";
          } else if (status === 400) {
            this.error = "Kontrollér pladsnummeret og pladstypen, og prøv igen.";
          } else if (status === 409) {
            this.error = "Pladsnummeret er allerede i brug.";
          } else {
            this.error = "Oprettelsen kunne ikke bekræftes. Kontrollér administrationen, før du prøver igen, så pladsen ikke oprettes to gange.";
          }
        } finally {
          this.saving = false;
        }
      },
      resetForm() {
        this.createdSpace = null;
        this.selectedType = "";
        this.spaceNumber = "";
        this.error = "";
      }
    }
  }).mount("#create-parking-app");
}
