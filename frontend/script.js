
let selectedPatient = null;
let latestPrediction = null;

const API_BASE = "";

// API helper
async function apiRequest(url, options = {}) {
    const response = await fetch(`${API_BASE}${url}`, {
        headers: {
            "Content-Type": "application/json",
            ...(options.headers || {})
        },
        ...options
    });

    const data = await response.json().catch(() => ({}));

    if (!response.ok) {
        throw new Error(data.detail || data.message || "Something went wrong.");
    }

    return data;
}

// Prevent database text from being interpreted as HTML
function escapeHTML(value) {
    return String(value ?? "")
        .replaceAll("&", "&amp;")
        .replaceAll("<", "&lt;")
        .replaceAll(">", "&gt;")
        .replaceAll('"', "&quot;")
        .replaceAll("'", "&#039;");
}

// Format probability values
function formatProbability(value) {
    if (value === undefined || value === null) {
        return "--";
    }

    const number = Number(value);

    if (Number.isNaN(number)) {
        return "--";
    }

    const percentage = number <= 1 ? number * 100 : number;

    return `${percentage.toFixed(2)}%`;
}

// Load patients into dropdown
async function loadPatients() {
    const dropdown = document.getElementById("encounterSelect");

    try {
        const data = await apiRequest("/patients");

        dropdown.innerHTML = '<option value="">Select a patient</option>';

        patients = data.patients || [];

        patients.forEach(patient => {
            const option = document.createElement("option");

            option.value = patient.encounter_id;
            option.textContent =
                `Encounter ${patient.encounter_id}`;

            dropdown.appendChild(option);
        });

    } catch (error) {
        console.error("Error loading patients:", error);
        dropdown.innerHTML =
            '<option value="">Unable to load patients</option>';

        alert(error.message);
    }
}

// Reset prediction section
function resetPrediction() {
    latestPrediction = null;

    document.getElementById("predictionResult").classList.add("hidden");

    document.getElementById("predictionOutcome").textContent = "--";
    document.getElementById("probLess30").textContent = "--";
    document.getElementById("probGreater30").textContent = "--";
    document.getElementById("probNoReadmission").textContent = "--";

    document.getElementById("followupEligibility").textContent = "";

    document.getElementById("addFollowupBtn").disabled = true;
    document.getElementById("predictBtn").disabled = !selectedPatient;
}

// View selected patient
async function viewPatient() {
    const encounterId =
        document.getElementById("encounterSelect").value;

    if (!encounterId) {
        alert("Please select a patient first.");
        return;
    }

    try {
        const patient = await apiRequest(
            `/patients/${encodeURIComponent(encounterId)}`
        );

        selectedPatient = patient;

        document.getElementById("patientName").textContent =
            patient.patient_name || "--";

        document.getElementById("patientEncounterId").textContent =
            patient.encounter_id ?? "--";

        document.getElementById("patientAge").textContent =
            patient.age ?? "--";

        document.getElementById("patientCity").textContent =
            patient.city || "--";

        document.getElementById("patientStay").textContent =
            patient.time_in_hospital ?? "--";

        document.getElementById("admissionType").textContent =
            patient.admission_type_id ?? "--";

        resetPrediction();

    } catch (error) {
        console.error("Error loading patient:", error);
        alert(error.message);
    }
}

// Generate readmission prediction
async function generatePrediction() {
    if (!selectedPatient) {
        alert("Please select a patient first.");
        return;
    }

    const button = document.getElementById("predictBtn");
    button.disabled = true;
    button.textContent = "Generating...";

    try {
        const encounterId = selectedPatient.encounter_id;

        const data = await apiRequest(
            `/predict/${encodeURIComponent(encounterId)}`,
            { method: "POST" }
        );

        latestPrediction = data;

        // Support the common response field names
        const predictedClass =
            data.predicted_class ??
            data.prediction ??
            data.predicted_label;

        const probabilities = data.probabilities || data;

        const less30 =
            probabilities.risk_within_30_days ??
            probabilities.prob_less_30 ??
            probabilities["<30"];

        const greater30 =
            probabilities.chance_after_30_days ??
            probabilities.prob_greater_30 ??
            probabilities[">30"];

        const noReadmission =
            probabilities.chance_not_readmitted ??
            probabilities.prob_no_readmission ??
            probabilities["NO"];

        const outcomeText =
            data.prediction_text ??
            data.prediction_label ??
            predictedClass ??
            "Prediction generated";

        document.getElementById("predictionOutcome").textContent =
            outcomeText;

        document.getElementById("probLess30").textContent =
            formatProbability(less30);

        document.getElementById("probGreater30").textContent =
            formatProbability(greater30);

        document.getElementById("probNoReadmission").textContent =
            formatProbability(noReadmission);

        const eligibilityMessage =
            document.getElementById("followupEligibility");

        const addButton =
            document.getElementById("addFollowupBtn");

        // Do not allow NO predictions into the follow-up list
        if (predictedClass === "NO") {
            eligibilityMessage.textContent =
                "This patient is not eligible for the follow-up list based on this prediction.";

            eligibilityMessage.style.color = "#b52a37";

            addButton.disabled = true;

        } else if (
            predictedClass === "<30" ||
            predictedClass === ">30"
        ) {
            eligibilityMessage.textContent =
                "This patient is eligible to be added to the follow-up list.";

            eligibilityMessage.style.color = "#218838";

            addButton.disabled = false;

        } else {
            eligibilityMessage.textContent =
                "Could not determine follow-up eligibility. Please check the prediction response.";

            eligibilityMessage.style.color = "#b52a37";

            addButton.disabled = true;
        }

        document.getElementById("predictionResult")
            .classList.remove("hidden");

    } catch (error) {
        console.error("Prediction error:", error);
        alert(error.message);

    } finally {
        button.disabled = false;
        button.textContent = "Generate Prediction";
    }
}

// Add patient to follow-up list
async function addToFollowUp() {
    if (!selectedPatient || !latestPrediction) {
        alert("Please generate a prediction first.");
        return;
    }

    const predictedClass =
        latestPrediction.predicted_class ??
        latestPrediction.prediction ??
        latestPrediction.predicted_label;

    // Frontend protection for NO predictions
    if (predictedClass === "NO") {
        alert("Patients predicted as NO cannot be added to follow-up.");
        return;
    }

    if (predictedClass !== "<30" && predictedClass !== ">30") {
        alert("The prediction result is not eligible for follow-up.");
        return;
    }

    try {
        await apiRequest(
            `/follow-up/${encodeURIComponent(selectedPatient.encounter_id)}`,
            { method: "POST" }
        );

        alert("Patient added to the follow-up list successfully!");

        await loadFollowUps();

    } catch (error) {
        console.error("Add follow-up error:", error);
        alert(error.message);
    }
}

// Load follow-up list
async function loadFollowUps() {
    const tableBody =
        document.getElementById("followupTableBody");

    const noFollowups =
        document.getElementById("noFollowups");

    tableBody.innerHTML = "";

    try {
        const data = await apiRequest("/follow-up");

        const followups = data.followups || data;

        if (!Array.isArray(followups) || followups.length === 0) {
            noFollowups.style.display = "block";
            return;
        }

        noFollowups.style.display = "none";

        followups.forEach(item => {
            const row = document.createElement("tr");

            const status = item.followup_status || "Pending";
            const isSuccess = status.toLowerCase() === "success";

            row.innerHTML = `
                <td>${escapeHTML(item.encounter_id)}</td>
                <td>${escapeHTML(item.patient_name || "--")}</td>
                <td>${escapeHTML(item.age ?? "--")}</td>
                <td>${escapeHTML(item.phone_number || "--")}</td>
                <td>
                    <span class="status-pill ${isSuccess ? "success" : ""}">
                        ${escapeHTML(status)}
                    </span>
                </td>
                <td>
                    <div class="action-buttons">
                        ${
                            !isSuccess
                                ? `<button class="update-btn"
                                    data-id="${escapeHTML(item.encounter_id)}">
                                    Update
                                   </button>`
                                : ""
                        }

                        <button class="remove-btn"
                            data-id="${escapeHTML(item.encounter_id)}">
                            Remove
                        </button>
                    </div>
                </td>
            `;

            tableBody.appendChild(row);
        });

    } catch (error) {
        console.error("Follow-up loading error:", error);
        noFollowups.textContent =
            "Unable to load the follow-up list: " + error.message;

        noFollowups.style.display = "block";
    }
}

// Update follow-up status to Success
async function updateFollowUp(encounterId) {
    const confirmed = confirm(
        "Do you want to mark this follow-up as Success?"
    );

    if (!confirmed) {
        return;
    }

    try {
        await apiRequest(
            `/follow-up/${encodeURIComponent(encounterId)}`,
            { method: "PATCH" }
        );

        alert("Follow-up status updated to Success!");

        await loadFollowUps();

    } catch (error) {
        console.error("Update error:", error);
        alert(error.message);
    }
}

// Remove patient from follow-up list
async function removeFromFollowUp(encounterId) {
    const confirmed = confirm(
        "Are you sure you want to remove this patient from the follow-up list?"
    );

    if (!confirmed) {
        return;
    }

    try {
        await apiRequest(
            `/follow-up/${encodeURIComponent(encounterId)}`,
            { method: "DELETE" }
        );

        alert("Patient removed from the follow-up list.");

        await loadFollowUps();

    } catch (error) {
        console.error("Remove error:", error);
        alert(error.message);
    }
}

// Button event listeners
document.addEventListener("DOMContentLoaded", () => {

    document.getElementById("viewPatientBtn")
        .addEventListener("click", viewPatient);

    document.getElementById("predictBtn")
        .addEventListener("click", generatePrediction);

    document.getElementById("addFollowupBtn")
        .addEventListener("click", addToFollowUp);

    // Handle Update and Remove buttons in the table
    document.getElementById("followupTableBody")
        .addEventListener("click", event => {

            const updateButton =
                event.target.closest(".update-btn");

            const removeButton =
                event.target.closest(".remove-btn");

            if (updateButton) {
                updateFollowUp(updateButton.dataset.id);
            }

            if (removeButton) {
                removeFromFollowUp(removeButton.dataset.id);
            }
        });

    document.getElementById("predictBtn").disabled = true;
    document.getElementById("addFollowupBtn").disabled = true;

    loadPatients();
    loadFollowUps();
});
