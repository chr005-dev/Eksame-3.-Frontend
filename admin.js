Vue.createApp({
  data() {
    return {
      spaces: [],
      loading: true,
      error: ""
    };
  },

  methods: {
    async fetchSpaces() {
      const token = sessionStorage.getItem("adminToken");

      if (!token) {
        window.location.replace("login.html");
        return;
      }

      this.loading = true;
      this.error = "";

      try {
        const response = await axios.get(
          "https://localhost:7054/Parking",
          {
            timeout: 8000,
            headers: {
              Authorization: `Bearer ${token}`
            }
          }
        );

        if (!Array.isArray(response.data)) {
          throw new Error("Ugyldigt svar fra API'et");
        }

        // Samme ID får kun én plads i listen.
        const uniqueSpaces = new Map(
          response.data.map(space => [space.id, space])
        );

        this.spaces = [...uniqueSpaces.values()]
          .sort((a, b) => a.id - b.id);

      } catch (error) {
        this.spaces = [];

        if (error.response?.status === 401) {
          this.logout();
          return;
        }

        this.error = error.response?.status === 403
          ? "Du har ikke administratoradgang."
          : "Parkeringspladserne kunne ikke hentes. Prøv igen senere.";
      } finally {
        this.loading = false;
      }
    },

    statusText(isOccupied) {
      if (isOccupied === true) return "Optaget";
      if (isOccupied === false) return "Ledig";
      return "Ukendt";
    },

    logout() {
      sessionStorage.removeItem("adminToken");
      window.location.replace("login.html");
    }
  },

  mounted() {
    this.fetchSpaces();
  }
}).mount("#admin-app");
