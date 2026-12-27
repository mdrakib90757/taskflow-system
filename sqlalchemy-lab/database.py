from sqlalchemy import create_engine
from sqlalchemy.orm import DeclarativeBase, sessionmaker

DATABASE_URL = "sqlite:///./lab.db"

# echo=True দিলে SQLAlchemy পেছনে যে আসল SQL কুয়েরি চালাচ্ছে, তা টার্মিনালে প্রিন্ট হবে
engine = create_engine(DATABASE_URL, connect_args={"check_same_thread": False}, echo=True)
SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)


class Base(DeclarativeBase):
    pass
