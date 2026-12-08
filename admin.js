function toDateInputValue(date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");

  return `${year}-${month}-${day}`;
}

const parkingMinutesFormat = new Intl.NumberFormat("da-DK", { maximumFractionDigits: 1 });
const historyDateFormat = new Intl.DateTimeFormat("da-DK", {
  day: "2-digit",
  month: "2-digit",
  year: "numeric"
});

function averageParkingMinutes(records, period) {
  let occupiedSince = null;
  let totalDuration = 0;
  let completed = 0;

  // Records are chronological. Use the full duration even if the stay started before the period.
  for (const change of records) {
    const timestamp = new Date(change.timestamp).getTime();
    if (timestamp > period.end.getTime()) break;

    if (change.isOccupied === true) {
      occupiedSince ??= timestamp;
      continue;
    }

    if (change.isOccupied === false && occupiedSince !== null
      && timestamp >= period.start.getTime() && timestamp > occupiedSince) {
      totalDuration += timestamp - occupiedSince;
      completed++;
    }

    occupiedSince = null;
  }

  return completed > 0 ? totalDuration / completed / 60_000 : null;
}

const PARKING_URL = "https://localhost:7054/Parking";
let historyRequestId = 0;
let spacesVersion = 0;

Vue.createApp({
  data() {
    const today = new Date();

    return {
      spaces: [],
      loading: true,
      error: "",
      deleteError: "",
      deletingSpaceId: null,
      spaceToDelete: null,
      pollTimer: null,
      clockTimer: null,
      now: Date.now(),
      fetching: false,
      prievousSensorStatus: {},
      notification: "",
      notificationUntil: 0,
      history: [],
      historyRecords: [],
      historyWeek: null,
      historyLoading: false,
      historyError: "",
      historySpace: null,
      historyMode: "week",
      historyDate: toDateInputValue(today)
    };
  },

  computed: {
    historyDateOptions() {
      const today = new Date();

      return Array.from({ length: 7 }, (_, index) => {
        const date = new Date(
          today.getFullYear(),
          today.getMonth(),
          today.getDate() - 6 + index
        );

        return {
          value: toDateInputValue(date),
          label: `${String(date.getDate()).padStart(2, "0")}.${String(date.getMonth() + 1).padStart(2, "0")}`
        };
      });
    },

    historyPeriod() {
      if (!this.historyWeek) return null;
      if (this.historyMode === "week") return this.historyWeek;
      if (!this.historyDate) return null;

      const [year, month, day] = this.historyDate.split("-").map(Number);
      const start = new Date(year, month - 1, day);
      const nextDay = new Date(year, month - 1, day + 1);
      const end = new Date(Math.min(this.historyWeek.end.getTime(), nextDay.getTime() - 1));
      return { start, end };
    },

    historyPeriodLabel() {
      if (!this.historyPeriod) return "";

      const start = historyDateFormat.format(this.historyPeriod.start);
      if (this.historyMode === "day") return start;
      return start + " – " + historyDateFormat.format(this.historyPeriod.end);
    },

    averageParkingTime() {
      if (!this.historyPeriod) return null;

      const minutes = averageParkingMinutes(this.historyRecords, this.historyPeriod);
      if (minutes === null) return null;
      if (minutes < 0.1) return "under 0,1 min.";
      return parkingMinutesFormat.format(minutes) + " min.";
    },

    selectedDayHistory() {
      if (!this.historyDate) return [];

      const [year, month, day] = this.historyDate.split("-").map(Number);

      return this.historyRecords.filter(change => {
        const date = new Date(change.timestamp);

        return date.getFullYear() === year
          && date.getMonth() === month - 1
          && date.getDate() === day;
      }).reverse();
    }
  },

  methods: {
    async fetchSpaces() {
      const token = sessionStorage.getItem("adminToken");

      if (!token) {
        window.location.replace("login.html");
        return;
      }

      if (this.fetching) return;
      this.fetching = true;
      const version = spacesVersion;
      this.error = "";

      try {
        const response = await axios.get(
          PARKING_URL,
          {
            timeout: 8000,
            headers: {
              Authorization: `Bearer ${token}`
            }
          }
        );

        if (version !== spacesVersion) return;

        if (!Array.isArray(response.data)) {
          throw new Error("Ugyldigt svar fra API'et");
        }

        // Samme ID får kun én plads i listen.
        const uniqueSpaces = new Map(
          response.data.map(space => [space.id, { ...space, spaceNumber: space.spaceNumber ?? space.id }])
        );

        this.spaces = [...uniqueSpaces.values()]
          .sort((a, b) => a.spaceNumber - b.spaceNumber);

      } catch (error) {
        if (version !== spacesVersion) return;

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
        this.fetching = false;
      }
    },
    async openDeleteDialog(space) {
      this.spaceToDelete = space;
      await this.$nextTick();

      const dialog = this.$refs.deleteDialog;
      dialog.returnValue = "";
      dialog.showModal();
    },

    handleDeleteDialogClose() {
      const space = this.spaceToDelete;
      this.spaceToDelete = null;

      if (space && this.$refs.deleteDialog.returnValue === "delete") {
        this.deleteSpace(space);
      }
    },

    async deleteSpace(space) {
      if (this.deletingSpaceId !== null) return;

      const token = sessionStorage.getItem("adminToken");
      if (!token) {
        this.logout();
        return;
      }

      this.deletingSpaceId = space.id;
      this.deleteError = "";

      try {
        await axios.delete(`${PARKING_URL}/${space.id}`, {
          timeout: 8000,
          headers: { Authorization: `Bearer ${token}` }
        });

        spacesVersion++;
        this.spaces = this.spaces.filter(current => current.id !== space.id);

        if (this.historySpace?.id === space.id) {
          this.closeHistory();
        }
      } catch (error) {
        const status = error.response?.status;
        if (status === 401) {
          this.logout();
        } else if (status === 403) {
          this.deleteError = "Du har ikke administratoradgang til at slette parkeringspladser.";
        } else if (status === 404) {
          this.deleteError = "Parkeringspladsen blev ikke fundet.";
        } else {
          this.deleteError = "Sletningen kunne ikke bekræftes. Kontrollér oversigten, før du prøver igen.";
        }
      } finally {
        this.deletingSpaceId = null;
      }
    },
    async fetchHistory(space) {
      const token = sessionStorage.getItem("adminToken");

      if (!token) {
        window.location.replace("login.html");
        return;
      }

      const requestId = ++historyRequestId;
      this.historySpace = space;
      this.history = [];
      this.historyRecords = [];
      this.historyWeek = null;
      this.historyError = "";
      this.historyLoading = true;
      this.historyMode = "week";
      this.historyDate = toDateInputValue(new Date());

      try {
        const response = await axios.get(
          `${PARKING_URL}/history?id=${encodeURIComponent(space.id)}`,
          {
            timeout: 8000,
            headers: {
              Authorization: `Bearer ${token}`
            }
          }
        );

        if (requestId !== historyRequestId) return;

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

        this.historyRecords = records;
        this.historyWeek = { start, end: now };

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

        // Calculate each interval before reversing the display order.
        this.history = entries.map((change, index) => ({
          ...change,
          fromTimestamp: change.timestamp,
          toTimestamp: entries[index + 1]?.timestamp ?? null
        })).reverse();
      } catch (error) {
        if (requestId !== historyRequestId) return;

        if (error.response?.status === 401) {
          this.logout();
          return;
        }

        this.historyError = error.response?.status === 403
          ? "Du har ikke administratoradgang."
          : "Historikken kunne ikke hentes. Prøv igen senere.";
      } finally {
        if (requestId === historyRequestId) {
          this.historyLoading = false;
        }
      }

    },
    closeHistory() {
      historyRequestId++;
      this.historySpace = null;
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
    sensorStatus(lastSensorLog) {
      if (!lastSensorLog) {
        return "Ukendt";
      }

      const utcLog = /Z$|[+-]\d{2}:\d{2}$/.test(lastSensorLog)
        ? lastSensorLog
        : lastSensorLog + "Z";

      const lastLog = new Date(utcLog).getTime();

      if (Number.isNaN(lastLog)) {
        return "Ukendt";
      }

      const secondsSinceLastLog =
        (this.now - lastLog) / 1000;

      if (secondsSinceLastLog >= 60) {
        return "Offline";
      }

      return "Online";
    },

    sensorStatusClass(lastSensorLog) {
      const status = this.sensorStatus(lastSensorLog);

      if (status === "Online") return "space-available";
      if (status === "Offline") return "space-occupied";

      return "space-unknown";
    },
    checkSensorStatusChanges() {
      for (const space of this.spaces) {
        const currentStatus = this.sensorStatus(space.lastSensorLog);
        const previousStatus = this.previousSensorStatuses[space.id];
        if (previousStatus === "Online" && currentStatus === "Offline") {
          this.notification = `Parkeringsplads ${space.spaceNumber}: Sensor offline`; this.notificationUntil = Date.now() + 8000;
        }
        this.previousSensorStatuses[space.id] = currentStatus;
      }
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

    formatTime(value) {
      const date = new Date(value);
      if (Number.isNaN(date.getTime())) return "Ukendt";

      return new Intl.DateTimeFormat("da-DK", {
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
    this.pollTimer = setInterval(() => { this.fetchSpaces(); }, 5000);
    this.clockTimer = setInterval(() => { this.now = Date.now(); this.checkSensorAlerts(); }, 1000);
  },
  beforeUnmount() {
    clearInterval(this.pollTimer); clearInterval(this.clockTimer);

  }
}).mount("#admin-app");
