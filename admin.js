Vue.createApp({
  data() {
    return {
      spaces: [],
      loading: true,
      error: "",
      history: [],
      historyLoading: false,
      historyError: "",
      historySpaceId: null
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
      async fetchHistory(id) {
    const token = sessionStorage.getItem("adminToken");

    if (!token) {
      window.location.replace("login.html");
      return;
    }

    this.historySpaceId = id;
    this.history = [];
    this.historyError = "";
    this.historyLoading = true;

    try {
      const response = await axios.get(
        `https://localhost:7054/Parking/history?id=${encodeURIComponent(id)}`,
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

      const now = new Date();
      const start = new Date(now.getFullYear(), now.getMonth(), now.getDate());
      start.setDate(start.getDate() - 6);

      const records = response.data
        .filter(change =>
          change &&
          change.timestamp &&
          !Number.isNaN(new Date(change.timestamp).getTime())
        )
        .sort((a, b) =>
          new Date(a.timestamp) - new Date(b.timestamp)
        );

      const statusAtPeriodStart = records
        .filter(change => new Date(change.timestamp) <= start)
        .slice(-1)[0];

      const changesAfterStart = records.filter(change => {
        const timestamp = new Date(change.timestamp);
        return timestamp > start && timestamp <= now;
      });

      const entries = [
        {
          timestamp: start.toISOString(),
          isOccupied: statusAtPeriodStart?.isOccupied ?? null,
          isPeriodStart: true
        },
        ...changesAfterStart.map(change => ({
          ...change,
          isPeriodStart: false
        }))
      ];

      this.history = entries.map((change, index) => ({
        ...change,
        fromTimestamp: change.timestamp,
        toTimestamp: entries[index + 1]?.timestamp ?? null
      }));
    } catch (error) {
      if (error.response?.status === 401) {
        this.logout();
        return;
      }

      this.historyError = error.response?.status === 403
        ? "Du har ikke administratoradgang."
        : "Historikken kunne ikke hentes. Prøv igen senere.";
    } finally {
      this.historyLoading = false;
    }
  },

    statusText(isOccupied) {
      if (isOccupied === true) return "Optaget";
      if (isOccupied === false) return "Ledig";
      return "Ukendt";
    },

    statusClass(isOccupied) {
      if (isOccupied === true) return "space-occupied";
      if (isOccupied === false) return "space-available";
      return "space-unknown";
    },

    formatTimestamp(value) {
      if (!value) return "Intet tidspunkt registreret";

      const date = new Date(value);
      if (Number.isNaN(date.getTime())) return "Ukendt";

      return new Intl.DateTimeFormat("da-DK", {
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit"
      }).format(date);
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
