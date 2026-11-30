import mysql.connector

def get_db_connection():
    connection = mysql.connector.connect(
        host="localhost",
        user="root",
        password="1957@",
        database="hospital_readmission"
    )
    return connection