const url = "https://localhost:7168/Vehicle"

Vue.createApp({
    data() {
        return {
            plate: "",
            vehicle: null,
            message: "",
            loading: false
        }
    },
    methods: {
        async getVehicle() {
            if (this.loading) return

            this.plate = this.plate.replace(/\s+/g, "").toUpperCase()
            this.vehicle = null

            if (!/^[A-Z0-9]{2,7}$/.test(this.plate)) {
                this.message = "Indtast en nummerplade med 2 til 7 bogstaver eller tal."
                return
            }

            this.loading = true
            this.message = "Slår nummerpladen op…"

            try {
                const response = await axios.get(url + "/" + encodeURIComponent(this.plate), {
                    timeout: 15000
                })
                this.vehicle = response.data
                this.message = ""
            } catch (error) {
                if (error.response?.status === 400) {
                    this.message = "Nummerpladen har et ugyldigt format."
                } else if (error.response?.status === 404) {
                    this.message = "Nummerpladen blev ikke fundet."
                } else {
                    this.message = "Opslaget kunne ikke gennemføres. Prøv igen senere."
                }
            } finally {
                this.loading = false
            }
        },
        formatDate(value) {
            if (!value) return "Ikke oplyst"

            const date = new Date(value)
            if (Number.isNaN(date.getTime())) return "Ikke oplyst"

            return date.toLocaleDateString("da-DK", { timeZone: "Europe/Copenhagen" })
        }
    }
}).mount("#app")
