from database import get_db_connection

try:
    connection = get_db_connection()

    print("MySQL connection successful!")

    cursor = connection.cursor()

    cursor.execute("SELECT DATABASE()")
    print("Connected database:", cursor.fetchone()[0])

    cursor.execute("SELECT COUNT(*) FROM patient_encounters")
    print("Total encounters:", cursor.fetchone()[0])

    cursor.close()
    connection.close()

except Exception as e:
    print("Connection failed:", e)