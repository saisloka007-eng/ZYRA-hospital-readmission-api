from fastapi import FastAPI
from fastapi import HTTPException
from fastapi.staticfiles import StaticFiles
from fastapi.responses import FileResponse
from pydantic import BaseModel
import joblib
import pandas as pd
from pathlib import Path
from database import get_db_connection

app = FastAPI(title="Hospital Readmission Prediction API")

# Load the 3-class model
model_data = joblib.load("readmission_model_new_compressed.pkl")

model = model_data["model"]
feature_columns = model_data["feature_columns"]
classes = model_data["classes"]
threshold = model_data["threshold"]

IDX_LT30 = classes.index("<30")
IDX_GT30 = classes.index(">30")
IDX_NO = classes.index("NO")

LABEL_TEXT = {
    "NO": "Will NOT be readmitted",
    ">30": "Will be readmitted AFTER 30 days",
    "<30": "Will be readmitted WITHIN 30 days"
}


class PatientData(BaseModel):
    age: float
    time_in_hospital: int
    num_lab_procedures: int
    num_medications: int
    number_inpatient: int
    number_emergency: int
    number_outpatient: int
    admission_type_id: int
class FollowUpUpdate(BaseModel):
    appointment_done: str


# Serve frontend files (CSS and JavaScript)
BASE_DIR = Path(__file__).resolve().parent
FRONTEND_DIR = BASE_DIR / "frontend"

app.mount(
    "/static",
    StaticFiles(directory=str(FRONTEND_DIR)),
    name="static"
)


@app.get("/", include_in_schema=False)
def home():
    return FileResponse(FRONTEND_DIR / "index.html")


@app.get("/patients")
def get_patients():
    connection = get_db_connection()
    cursor = connection.cursor(dictionary=True)

    try:
        cursor.execute("""
            SELECT encounter_id, age, time_in_hospital,
                   num_lab_procedures, num_medications,
                   number_inpatient, number_emergency,
                   number_outpatient, admission_type_id
            FROM patient_encounters
            ORDER BY encounter_id
        """)

        patients = cursor.fetchall()
        return patients

    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

    finally:
        cursor.close()
        connection.close()

    return {
        "total_patients": len(patients),
        "patients": patients
    }


@app.get("/patients/{encounter_id}")
def get_patient(encounter_id: int):
    connection = get_db_connection()
    cursor = connection.cursor(dictionary=True)

    cursor.execute("""
        SELECT p.*, c.patient_name, c.contact_reference,
               c.city, c.data_type
        FROM patient_encounters p
        LEFT JOIN patient_contacts c
        ON p.encounter_id = c.encounter_id
        WHERE p.encounter_id = %s
    """, (encounter_id,))

    patient = cursor.fetchone()

    cursor.close()
    connection.close()

    if patient is None:
        return {"message": "Patient encounter not found"}

    return patient


@app.post("/predict")
def predict(data: PatientData):

    patient_data = data.model_dump()
    df = pd.DataFrame([patient_data])

    df["age_mid"] = df["age"]
    df["meds_per_day"] = (
        df["num_medications"] / df["time_in_hospital"]
    )

    for t in range(1, 9):
        df[f"adm_{t}"] = (
            df["admission_type_id"] == t
        ).astype(int)

    input_df = df[feature_columns].astype(float)

    probabilities = model.predict_proba(input_df)[0]

    p_no = float(probabilities[IDX_NO])
    p_gt30 = float(probabilities[IDX_GT30])
    p_lt30 = float(probabilities[IDX_LT30])

    if p_lt30 >= threshold:
        prediction = "<30"
    else:
        prediction = "NO" if p_no >= p_gt30 else ">30"

    formatted_output = (
        f"Risk of readmission within 30 days : {p_lt30 * 100:.1f}%\n"
        f"Chance readmitted after 30 days    : {p_gt30 * 100:.1f}%\n"
        f"Chance NOT readmitted              : {p_no * 100:.1f}%\n"
        f"PREDICTION: {LABEL_TEXT[prediction]}\n"
        f"----------------------------------------------------"
    )

    return {
        "risk_within_30_days": round(p_lt30 * 100, 2),
        "chance_after_30_days": round(p_gt30 * 100, 2),
        "chance_not_readmitted": round(p_no * 100, 2),
        "threshold": round(float(threshold), 4),
        "predicted_class": prediction,
        "prediction": LABEL_TEXT[prediction],
        "formatted_output": formatted_output
    }


@app.post("/predict/{encounter_id}")
def predict_patient(encounter_id: int):

    connection = get_db_connection()
    cursor = connection.cursor(dictionary=True)

    cursor.execute("""
        SELECT age, time_in_hospital, num_lab_procedures,
               num_medications, number_inpatient,
               number_emergency, number_outpatient,
               admission_type_id
        FROM patient_encounters
        WHERE encounter_id = %s
    """, (encounter_id,))

    patient = cursor.fetchone()

    cursor.close()
    connection.close()

    if patient is None:
        return {"message": "Patient encounter not found"}

    data = PatientData(**patient)
    result = predict(data)

    connection = get_db_connection()
    cursor = connection.cursor()

    cursor.execute("""
        INSERT INTO predictions (
            encounter_id,
            risk_within_30_days,
            chance_after_30_days,
            chance_not_readmitted,
            predicted_class
        )
        VALUES (%s, %s, %s, %s, %s)
    """, (
        encounter_id,
        result["risk_within_30_days"],
        result["chance_after_30_days"],
        result["chance_not_readmitted"],
        result["predicted_class"]
    ))

    connection.commit()
    cursor.close()
    connection.close()

    return {
        "encounter_id": encounter_id,
        "prediction_result": result
    }


@app.post("/follow-up/{encounter_id}")
def add_to_follow_up(encounter_id: int):

    connection = get_db_connection()
    cursor = connection.cursor()

    try:
        # Check whether patient exists
        cursor.execute(
            "SELECT encounter_id FROM patient_encounters WHERE encounter_id = %s",
            (encounter_id,)
        )

        patient = cursor.fetchone()

        if patient is None:
            raise HTTPException(
                status_code=404,
                detail="Patient encounter not found"
            )

        # Check the latest prediction
        cursor.execute(
            """
            SELECT predicted_class
            FROM predictions
            WHERE encounter_id = %s
            ORDER BY prediction_time DESC
            LIMIT 1
            """,
            (encounter_id,)
        )

        prediction = cursor.fetchone()

        if prediction is None:
            raise HTTPException(
                status_code=400,
                detail="Generate a prediction before adding to follow-up"
            )

        predicted_class = str(prediction[0]).strip().upper()


        # Check for existing follow-up
        cursor.execute(
            "SELECT followup_id FROM follow_up_list WHERE encounter_id = %s",
            (encounter_id,)
        )

        existing = cursor.fetchone()

        if existing:
            return {
                "message": "Encounter already in follow-up list"
            }

        # Add patient to follow-up
        cursor.execute(
            "INSERT INTO follow_up_list (encounter_id) VALUES (%s)",
            (encounter_id,)
        )

        connection.commit()

        return {
            "message": "Encounter successfully added to follow-up list",
            "encounter_id": encounter_id,
            "status": "Pending"
        }

    finally:
        cursor.close()
        connection.close()

@app.get("/follow-up")
def get_follow_up_list():

    connection = get_db_connection()
    cursor = connection.cursor(dictionary=True)

    cursor.execute("""
    SELECT
        f.followup_id,
        f.encounter_id,
        f.followup_status,
        f.added_at,
        c.patient_name,
        c.contact_reference,
        c.phone_number,
        c.city,
        c.data_type
    FROM follow_up_list f
    JOIN patient_contacts c
    ON f.encounter_id = c.encounter_id
    ORDER BY f.added_at DESC
""")

    followups = cursor.fetchall()

    cursor.close()
    connection.close()

    return {
        "total_followups": len(followups),
        "follow_up_list": followups
    }

@app.put("/follow-up/{encounter_id}")
def update_follow_up(encounter_id: int, data: FollowUpUpdate):

    appointment_done = data.appointment_done.strip().lower()

    if appointment_done not in ["yes", "no"]:
        raise HTTPException(
            status_code=400,
            detail="Please select Yes or No"
        )

    new_status = "Success" if appointment_done == "yes" else "Cancelled"

    connection = get_db_connection()
    cursor = connection.cursor()

    try:
        cursor.execute(
            """
            UPDATE follow_up_list
            SET followup_status = %s
            WHERE encounter_id = %s
            """,
            (new_status, encounter_id)
        )

        if cursor.rowcount == 0:
            connection.rollback()

            cursor.execute(
                "SELECT encounter_id FROM follow_up_list WHERE encounter_id = %s",
                (encounter_id,)
            )

            if cursor.fetchone() is None:
                raise HTTPException(
                    status_code=404,
                    detail="Follow-up record not found"
                )

        connection.commit()

        return {
            "message": "Follow-up status updated successfully",
            "encounter_id": encounter_id,
            "status": new_status
        }

    finally:
        cursor.close()
        connection.close()
        
@app.delete("/follow-up/{encounter_id}")
def remove_from_follow_up(encounter_id: int):

    connection = get_db_connection()
    cursor = connection.cursor()

    cursor.execute(
        "DELETE FROM follow_up_list WHERE encounter_id = %s",
        (encounter_id,)
    )

    deleted = cursor.rowcount

    connection.commit()
    cursor.close()
    connection.close()

    if deleted == 0:
        return {"message": "Encounter not found in follow-up list"}

    return {
        "message": "Encounter successfully removed from follow-up list",
        "encounter_id": encounter_id
    }