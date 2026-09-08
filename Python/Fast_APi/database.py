from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

db_url = "postgresql://ssot:stnly123%40ghb@localhost:5432/ssot"
engine =create_engine(db_url)
SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)