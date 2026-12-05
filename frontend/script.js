/* ==========================================
   ZYRA - HOSPITAL READMISSION PREDICTION SYSTEM
   Frontend JavaScript
========================================== */

// Currently selected patient
let selectedPatient = null;

// All patient records
let patients = [];

// Most recent prediction class
let latestPredictionClass = null;

// ==========================================
// 1. HELPER FUNCTION: API REQUESTS
// ==========================================

async function apiRequest(url, options = {}) {
  const response = await fetch(url, options);

  const data = await response.json();

  if (!response.ok) {
    throw new Error(data.detail || data.message || "Something went wrong");
  }

  return data;
}

// ==========================================
// 2. DASHBOARD SUMMARY CARDS
// ==========================================

function updateDashboardStats(followups) {
  const totalPatientsEl = document.getElementById("statTotalPatients");

  const totalFollowupsEl = document.getElementById("statTotalFollowups");

  const pendingEl = document.getElementById("statPending");

  const successEl = document.getElementById("statSuccess");

  const cancelledEl = document.getElementById("statCancelled");

  // Total patients
  if (totalPatientsEl) {
    totalPatientsEl.textContent = patients.length;
  }

  // Only update follow-up statistics when
  // actual follow-up data has been provided.
  if (!Array.isArray(followups)) {
    return;
  }

  const pendingCount = followups.filter(
    (item) => item.followup_status === "Pending",
  ).length;

  const successCount = followups.filter(
    (item) => item.followup_status === "Success",
  ).length;

  const cancelledCount = followups.filter(
    (item) => item.followup_status === "Cancelled",
  ).length;

  if (totalFollowupsEl) {
    totalFollowupsEl.textContent = followups.length;
  }

  if (pendingEl) {
    pendingEl.textContent = pendingCount;
  }

  if (successEl) {
    successEl.textContent = successCount;
  }

  if (cancelledEl) {
    cancelledEl.textContent = cancelledCount;
  }
}

// ==========================================
// 3. DARK MODE
// ==========================================

function applyTheme(theme) {
  const selectedTheme = theme === "dark" ? "dark" : "light";

  document.documentElement.setAttribute("data-theme", selectedTheme);

  const themeToggle = document.getElementById("themeToggle");

  if (themeToggle) {
    if (selectedTheme === "dark") {
      themeToggle.textContent = "☀️";

      themeToggle.setAttribute("aria-label", "Switch to light mode");

      themeToggle.setAttribute("title", "Switch to light mode");
    } else {
      themeToggle.textContent = "🌙";

      themeToggle.setAttribute("aria-label", "Switch to dark mode");

      themeToggle.setAttribute("title", "Switch to dark mode");
    }
  }

  try {
    localStorage.setItem("zyra-theme", selectedTheme);
  } catch (error) {
    console.warn("Unable to save theme preference:", error);
  }
}

function initializeTheme() {
  let savedTheme = "light";

  try {
    savedTheme = localStorage.getItem("zyra-theme") || "light";
  } catch (error) {
    console.warn("Unable to read saved theme:", error);
  }

  applyTheme(savedTheme);

  const themeToggle = document.getElementById("themeToggle");

  if (themeToggle) {
    themeToggle.addEventListener("click", function () {
      const currentTheme =
        document.documentElement.getAttribute("data-theme") || "light";

      const newTheme = currentTheme === "dark" ? "light" : "dark";

      applyTheme(newTheme);
    });
  }
}

// ==========================================
// 4. LOAD ALL PATIENTS
// ==========================================
async function loadPatients() {
    const encounterSelect = document.getElementById("encounterSelect");

    try {
        const data = await apiRequest("/patients");

        patients = Array.isArray(data) ? data : (data.patients || []);

        if (encounterSelect) {
            encounterSelect.innerHTML =
                '<option value="">Select an Encounter ID</option>';

            patients.forEach(function (patient) {
                const option = document.createElement("option");

                option.value = patient.encounter_id;
                option.textContent = patient.encounter_id;

                encounterSelect.appendChild(option);
            });
        }

        updateDashboardStats();

        console.log("Patients loaded successfully:", patients);

    } catch (error) {
        console.error("Error loading patients:", error);
        alert("Unable to load patients. Please check the backend.");
    }
}
// ==========================================
// 5. DISPLAY PATIENT INFORMATION
// ==========================================

async function viewPatient() {
  const encounterSelect = document.getElementById("encounterSelect");

  const encounterId = encounterSelect ? encounterSelect.value : "";

  if (!encounterId) {
    alert("Please select an Encounter ID first.");

    return;
  }

  try {
    const patient = await apiRequest(`/patients/${encounterId}`);

    if (patient.message) {
      alert(patient.message);
      return;
    }

    selectedPatient = patient;
    latestPredictionClass = null;

    // Patient information elements

    const patientName = document.getElementById("patientName");

    const patientEncounterId = document.getElementById("patientEncounterId");

    const patientAge = document.getElementById("patientAge");

    const patientCity = document.getElementById("patientCity");

    const patientStay = document.getElementById("patientStay");

    const admissionType = document.getElementById("admissionType");

    if (patientName) {
      patientName.textContent = patient.patient_name || "Not available";
    }

    if (patientEncounterId) {
      patientEncounterId.textContent = patient.encounter_id;
    }

    if (patientAge) {
      patientAge.textContent =
        patient.age != null ? patient.age + " years" : "Not available";
    }

    if (patientCity) {
      patientCity.textContent = patient.city || "Not available";
    }

    if (patientStay) {
      patientStay.textContent =
        patient.time_in_hospital != null
          ? patient.time_in_hospital + " days"
          : "Not available";
    }

    if (admissionType) {
      admissionType.textContent = patient.admission_type_id ?? "Not available";
    }

    // Reset previous prediction

    const predictionOutcome = document.getElementById("predictionOutcome");

    if (predictionOutcome) {
      predictionOutcome.textContent = "Awaiting Prediction";

      predictionOutcome.classList.remove("high-risk");
    }

    const probLess30 = document.getElementById("probLess30");

    const probGreater30 = document.getElementById("probGreater30");

    const probNoReadmission = document.getElementById("probNoReadmission");

    const detailsContent = document.getElementById("detailsContent");

    const predictionDetails = document.getElementById("predictionDetails");

    const addFollowupBtn = document.getElementById("addFollowupBtn");

    if (probLess30) {
      probLess30.textContent = "--%";
    }

    if (probGreater30) {
      probGreater30.textContent = "--%";
    }

    if (probNoReadmission) {
      probNoReadmission.textContent = "--%";
    }

    if (detailsContent) {
      detailsContent.textContent = "";
    }

    if (predictionDetails) {
      predictionDetails.style.display = "none";
    }

    if (addFollowupBtn) {
      addFollowupBtn.disabled = true;

      addFollowupBtn.textContent = "Add to Follow-up";
    }

    console.log("Patient information loaded:", patient);
  } catch (error) {
    console.error("Unable to fetch patient:", error);

    alert("Unable to load patient information: " + error.message);
  }
}

// ==========================================
// 6. GENERATE READMISSION PREDICTION
// ==========================================

async function generatePrediction() {
  if (!selectedPatient) {
    alert("Please select and view a patient first.");

    return;
  }

  const encounterId = selectedPatient.encounter_id;

  const predictBtn = document.getElementById("predictBtn");

  if (predictBtn) {
    predictBtn.disabled = true;

    predictBtn.textContent = "Generating Prediction...";
  }

  try {
    const data = await apiRequest(`/predict/${encounterId}`, {
      method: "POST",
    });

    const result = data.prediction_result;

    // Save predicted class
    latestPredictionClass = String(
      result.predicted_class ?? result.prediction ?? "",
    ).trim();

    // Display prediction outcome

    const predictionElement = document.getElementById("predictionOutcome");

    if (predictionElement) {
      predictionElement.textContent = result.prediction;

      predictionElement.classList.toggle(
        "high-risk",
        latestPredictionClass === "<30",
      );
    }

    // Display probabilities

    const probLess30 = document.getElementById("probLess30");

    const probGreater30 = document.getElementById("probGreater30");

    const probNoReadmission = document.getElementById("probNoReadmission");

    const detailsContent = document.getElementById("detailsContent");

    if (probLess30) {
      probLess30.textContent =
        Number(result.risk_within_30_days).toFixed(2) + "%";
    }

    if (probGreater30) {
      probGreater30.textContent =
        Number(result.chance_after_30_days).toFixed(2) + "%";
    }

    if (probNoReadmission) {
      probNoReadmission.textContent =
        Number(result.chance_not_readmitted).toFixed(2) + "%";
    }

    // Display prediction details

    if (detailsContent) {
      detailsContent.textContent = result.formatted_output || "";
    }

    const predictionDetails = document.getElementById("predictionDetails");

    // Enable follow-up after prediction.
    // If prediction is NO, addToFollowUp()
    // will ask the user for confirmation.

    const addFollowupBtn = document.getElementById("addFollowupBtn");

    if (addFollowupBtn) {
      addFollowupBtn.disabled = false;

      addFollowupBtn.textContent = "Add to Follow-up";
    }

    console.log("Prediction generated:", result);
  } catch (error) {
    console.error("Prediction error:", error);

    alert("Unable to generate prediction. Please try again.");
  } finally {
    if (predictBtn) {
      predictBtn.disabled = false;

      predictBtn.textContent = "Generate Prediction";
    }
  }
}

// ==========================================
// 7. ADD PATIENT TO FOLLOW-UP LIST
// ==========================================

async function addToFollowUp() {
  if (!selectedPatient) {
    alert("Please select a patient first.");

    return;
  }

  const encounterId = selectedPatient.encounter_id;

  const isNoReadmission = latestPredictionClass === "NO";

  if (isNoReadmission) {
    const confirmAction = confirm(
      "This patient is predicted NOT to be readmitted.\n\n" +
        "Do you still want to add this patient to the follow-up list?",
    );

    if (!confirmAction) {
      return;
    }
  }

  try {
    const data = await apiRequest(`/follow-up/${encounterId}`, {
      method: "POST",
    });

    alert(data.message);

    await loadFollowUps();
  } catch (error) {
    console.error("Follow-up error:", error);

    alert("Unable to add patient: " + error.message);
  }
}

// ==========================================
// 8. LOAD FOLLOW-UP LIST
// ==========================================

async function loadFollowUps() {
  const tableBody = document.getElementById("followupTableBody");

  const noFollowups = document.getElementById("noFollowups");

  if (!tableBody) {
    console.warn("Follow-up table body was not found.");

    return;
  }

  try {
    const data = await apiRequest("/follow-up");

    const followups = data.follow_up_list || [];

    // Update dashboard statistics
    updateDashboardStats(followups);

    tableBody.innerHTML = "";

    if (followups.length === 0) {
      if (noFollowups) {
        noFollowups.style.display = "block";
      }

      return;
    }

    if (noFollowups) {
      noFollowups.style.display = "none";
    }

    for (const followup of followups) {
      const row = document.createElement("tr");

      // Encounter ID

      const encounterCell = document.createElement("td");

      encounterCell.textContent = followup.encounter_id;

      // Patient Age

      const ageCell = document.createElement("td");

      try {
        const patient = await apiRequest(`/patients/${followup.encounter_id}`);

        ageCell.textContent =
          patient.age != null ? patient.age + " years" : "--";
      } catch (error) {
        ageCell.textContent = "--";
      }

      // Phone Number

      const phoneCell = document.createElement("td");

      phoneCell.textContent = followup.phone_number || "Not available";

      // Follow-up Status

      const statusCell = document.createElement("td");

      let statusSelect = null;

      if (followup.followup_status === "Success") {
        const badge = document.createElement("span");

        badge.className = "status-badge status-success";

        badge.textContent = "Success";

        statusCell.appendChild(badge);
      } else if (followup.followup_status === "Cancelled") {
        const badge = document.createElement("span");

        badge.className = "status-badge status-cancelled";

        badge.textContent = "Cancelled";

        statusCell.appendChild(badge);
      } else {
        statusSelect = document.createElement("select");

        statusSelect.className = "status-select";

        statusSelect.innerHTML = `
                    <option value="">Select Status</option>
                    <option value="yes">Success</option>
                    <option value="no">Cancelled</option>
                `;

        statusCell.appendChild(statusSelect);
      }

      // Action Button

      const actionCell = document.createElement("td");

      const updateButton = document.createElement("button");

      updateButton.textContent = "Update";

      updateButton.className = "remove-followup-btn";

      if (followup.followup_status !== "Pending") {
        updateButton.disabled = true;

        updateButton.textContent = "Updated";
      } else {
        updateButton.addEventListener("click", async function () {
          if (!statusSelect || !statusSelect.value) {
            alert("Please select a status.");

            return;
          }

          updateButton.disabled = true;

          updateButton.textContent = "Updating...";

          await updateFollowUp(followup.encounter_id, statusSelect.value);
        });
      }

      actionCell.appendChild(updateButton);

      // Add cells to row

      row.appendChild(encounterCell);
      row.appendChild(ageCell);
      row.appendChild(phoneCell);
      row.appendChild(statusCell);
      row.appendChild(actionCell);

      tableBody.appendChild(row);
    }
  } catch (error) {
    console.error("Error loading follow-ups:", error);

    alert("Unable to load follow-up records.");
  }
}

// ==========================================
// 9. UPDATE FOLLOW-UP STATUS
// ==========================================

async function updateFollowUp(encounterId, appointmentDone) {
  try {
    const data = await apiRequest(`/follow-up/${encounterId}`, {
      method: "PUT",

      headers: {
        "Content-Type": "application/json",
      },

      body: JSON.stringify({
        appointment_done: appointmentDone,
      }),
    });

    alert(
      "Follow-up status updated successfully!\n" + "New Status: " + data.status,
    );

    // Reload table to show saved status
    // and lock the completed status.

    await loadFollowUps();
  } catch (error) {
    console.error("Update error:", error);

    alert("Unable to update status: " + error.message);

    await loadFollowUps();
  }
}

// ==========================================
// 10. REMOVE PATIENT FROM FOLLOW-UP LIST
// ==========================================

async function removeFromFollowUp(encounterId) {
  const confirmed = confirm(
    "Are you sure you want to remove this patient from the follow-up list?",
  );

  if (!confirmed) {
    return;
  }

  try {
    const data = await apiRequest(`/follow-up/${encounterId}`, {
      method: "DELETE",
    });

    alert(data.message);

    await loadFollowUps();
  } catch (error) {
    console.error("Error removing follow-up:", error);

    alert("Unable to remove follow-up record: " + error.message);
  }
}

// ==========================================
// 11. CONNECT BUTTONS AND INITIALIZE
// ==========================================

document.addEventListener("DOMContentLoaded", function () {
  // Initialize dark mode

  initializeTheme();

  // View patient button

  const viewPatientBtn = document.getElementById("viewPatientBtn");

  if (viewPatientBtn) {
    viewPatientBtn.addEventListener("click", viewPatient);
  }

  // Generate prediction button

  const predictBtn = document.getElementById("predictBtn");

  if (predictBtn) {
    predictBtn.addEventListener("click", generatePrediction);
  }

  // Add to follow-up button

  const addFollowupBtn = document.getElementById("addFollowupBtn");

  if (addFollowupBtn) {
    addFollowupBtn.addEventListener("click", addToFollowUp);

    addFollowupBtn.textContent = "Add to Follow-up";

    addFollowupBtn.disabled = true;
  }

  // Load patient and follow-up data

  loadPatients();

  loadFollowUps();
});
