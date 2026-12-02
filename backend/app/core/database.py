import os
import urllib.parse
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker, declarative_base

# Cấu hình mặc định: SQL Server Express trên máy local với Windows Authentication
SQL_SERVER = os.getenv("SQL_SERVER", r".\SQLEXPRESS")
SQL_DATABASE = os.getenv("SQL_DATABASE", "CarPoolingDB")
SQL_DRIVER = os.getenv("SQL_DRIVER", "ODBC Driver 18 for SQL Server")

odbc_conn_str = (
    f"DRIVER={{{SQL_DRIVER}}};"
    f"SERVER={SQL_SERVER};"
    f"DATABASE={SQL_DATABASE};"
    f"Trusted_Connection=yes;"
    f"TrustServerCertificate=yes;"
)

_raw_db_url = os.getenv("DATABASE_URL")
if _raw_db_url:
    # Chuẩn hóa URL PostgreSQL của Render (postgres:// -> postgresql+psycopg2://)
    if _raw_db_url.startswith("postgres://"):
        SQLALCHEMY_DATABASE_URL = _raw_db_url.replace("postgres://", "postgresql+psycopg2://", 1)
    elif _raw_db_url.startswith("postgresql://"):
        SQLALCHEMY_DATABASE_URL = _raw_db_url.replace("postgresql://", "postgresql+psycopg2://", 1)
    else:
        SQLALCHEMY_DATABASE_URL = _raw_db_url
else:
    SQLALCHEMY_DATABASE_URL = f"mssql+pyodbc:///?odbc_connect={urllib.parse.quote_plus(odbc_conn_str)}"

engine = create_engine(
    SQLALCHEMY_DATABASE_URL,
    pool_pre_ping=True,
    future=True,
)

SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)
Base = declarative_base()


def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
