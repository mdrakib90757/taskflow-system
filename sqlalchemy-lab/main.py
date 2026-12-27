from fastapi import FastAPI
from sqladmin import Admin, ModelView

from database import engine
from models import Author, Book

app = FastAPI(title="SQLAlchemy + Alembic Learning Lab")

# ব্রাউজারে /admin ওপেন করলেই SQLAlchemy-র সব টেবিল UI আকারে দেখা যাবে
admin = Admin(app, engine)


class AuthorAdmin(ModelView, model=Author):
    column_list = [Author.id, Author.name, Author.email]


class BookAdmin(ModelView, model=Book):
    column_list = [Book.id, Book.title, Book.pages, Book.author_id]


admin.add_view(AuthorAdmin)
admin.add_view(BookAdmin)


@app.get("/")
def home():
    return {"message": "Open http://127.0.0.1:8001/admin in your browser to see the Database UI!"}
