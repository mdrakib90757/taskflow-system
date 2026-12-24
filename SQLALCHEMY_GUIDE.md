# SQLAlchemy 2.0 ORM — 8-Step Learning Guide

## সংক্ষিপ্ত বাংলা সারাংশ (Quick Overview)

### ১. Declare Models (টেবিল ও কলামের নকশা)
- `class Base(DeclarativeBase):` এটি সব মডেলের মূল ক্লাস। এর মাধ্যমেই SQLAlchemy বুঝতে পারে কোন Python ক্লাসগুলো ডাটাবেজের টেবিল হিসেবে কাজ করবে।
- `__tablename__ = "user_account"`: ডাটাবেজে টেবিলের আসল নাম কী হবে তা ঠিক করে।
- `Mapped[...]`: Python-এর টাইপ অ্যানোটেশন দেখে SQLAlchemy নিজেই SQL ডেটা-টাইপ ঠিক করে:
  - `Mapped[int]` → `INTEGER NOT NULL`
  - `Mapped[str]` → `VARCHAR NOT NULL`
  - `Mapped[Optional[str]]` → `VARCHAR NULL` (খালি রাখা যাবে)
- `mapped_column(...)`: কলামের বিশেষ নিয়ম সেট করে—যেমন `primary_key=True`, `String(30)` (সর্বোচ্চ ৩০ অক্ষর), বা `ForeignKey("user_account.id")` (অন্য টেবিলের সাথে লিংক)।
- `relationship(back_populates=..., cascade="all, delete-orphan")`: এটি ডাটাবেজে কোনো কলাম বানায় না, বরং Python কোডে দুটি ক্লাসের মধ্যে সেতু তৈরি করে। এর ফলে `user.addresses` লিখলেই ওই ইউজারের সব ঠিকানা পাওয়া যায়, আর `cascade` থাকার কারণে ইউজার ডিলিট হলে তার সব ঠিকানাও অটো ডিলিট হয়।

### ২. Create an Engine (`create_engine`)
- `engine = create_engine("sqlite://", echo=True)`
- `Engine` হলো ডাটাবেজের সাথে যোগাযোগের মূল কেন্দ্র। এটি ভেতরে একটি **Connection Pool** ধরে রাখে, যাতে প্রতিবার নতুন কানেকশন খুলতে সময় নষ্ট না হয়।
- `echo=True` দিলে SQLAlchemy পেছনে যে আসল SQL কুয়েরিগুলো চালাচ্ছে, সেগুলো টার্মিনালে প্রিন্ট করে দেখায় (শেখা ও ডিবাগিংয়ের জন্য খুবই কাজের)।

### ৩. Emit CREATE TABLE DDL (`create_all`)
- `Base.metadata.create_all(engine)`
- আপনার সব মডেলের নকশা `Base.metadata`-তে জমা থাকে। `create_all(engine)` ডাটাবেজে গিয়ে প্রথমে চেক করে (`PRAGMA ...`) টেবিলগুলো আগে থেকেই আছে কিনা—না থাকলে `CREATE TABLE ...` SQL চালিয়ে টেবিলগুলো তৈরি করে দেয়।

### ৪. Create Objects and Persist (`Session`, `add_all`, `commit`)
- `with Session(engine) as session:` — `Session` হলো আপনার ডাটাবেজ কাজের ঘর (Transaction)। `with` ব্লক ব্যবহার করলে কাজ শেষে সেশনটি নিরাপদে বন্ধ হয়ে যায়।
- `session.add_all([spongebob, sandy, patrick])` — অবজেক্টগুলোকে ডাটাবেজে পাঠানোর জন্য প্রস্তুত করে (এখনো সেভ হয়নি)।
- `session.commit()` — প্রথমে `flush` করে `INSERT INTO ...` SQL ডাটাবেজে পাঠায়, তারপর ট্রানজেকশন স্থায়ীভাবে সেভ (`COMMIT`) করে।

### ৫. Simple SELECT (`select()`, `where()`, `scalars()`)
- `stmt = select(User).where(User.name.in_(["spongebob", "sandy"]))`
- এটি একটি `SELECT ... FROM user_account WHERE user_account.name IN (?, ?)` কুয়েরি তৈরি করে।
- `session.scalars(stmt)` — কুয়েরিটি চালিয়ে সরাসরি `User` অবজেক্টগুলো রিটার্ন করে, যাতে `for user in ...` লুপ চালানো যায়।

### ৬. SELECT with JOIN (`.join()`)
- `select(Address).join(Address.user).where(User.name == "sandy").where(Address.email_address == "...")`
- `.join(Address.user)` স্বয়ংক্রিয়ভাবে `JOIN user_account ON user_account.id = address.user_id` তৈরি করে।
- একাধিক `.where()` দিলে সেগুলো `AND` দিয়ে যুক্ত হয়।

### ৭. Make Changes (Update & Lazy Load)
- `Session` তার ভেতরের সব অবজেক্টের পরিবর্তন অটোমেটিক ট্র্যাক করে।
- `sandy_address.email_address = "sandy_cheeks@sqlalchemy.org"` লিখে `session.commit()` দিলেই SQLAlchemy নিজেই বুঝে নেয় কোন ফিল্ড বদলেছে এবং `UPDATE address SET email_address=? WHERE id=?` চালায়।
- `patrick.addresses` অ্যাক্সেস করার সাথে সাথে SQLAlchemy আলাদা `SELECT` চালিয়ে ডেটা আনে—একে **Lazy Load** বলে।

### ৮. Some Deletes (`flush()`, `delete()`, `cascade`)
- `session.flush()`: `commit()` না করেই পেন্ডিং পরিবর্তনগুলোর SQL (`DELETE FROM ...`) ডাটাবেজে পাঠায় (তবে ট্রানজেকশন তখনো খোলা থাকে)।
- `session.delete(patrick)` + `session.commit()`: `patrick`-কে ডিলিট করার জন্য মার্ক করে, আর `commit()` করলে `cascade` থাকার কারণে আগে `patrick`-এর সব `Address` ডিলিট করে এবং তারপর `patrick`-কে ডিলিট করে।

---

## 1. Declare Models (`DeclarativeBase`, `Mapped`, `mapped_column`, `relationship`)
```python
from typing import List, Optional
from sqlalchemy import ForeignKey, String
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column, relationship

class Base(DeclarativeBase):
    pass

class User(Base):
    __tablename__ = "user_account"

    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(30))
    fullname: Mapped[Optional[str]]

    addresses: Mapped[List["Address"]] = relationship(
        back_populates="user", cascade="all, delete-orphan"
    )

class Address(Base):
    __tablename__ = "address"

    id: Mapped[int] = mapped_column(primary_key=True)
    email_address: Mapped[str]
    user_id: Mapped[int] = mapped_column(ForeignKey("user_account.id"))

    user: Mapped["User"] = relationship(back_populates="addresses")
```
- `Base(DeclarativeBase)`: Base class that maps Python classes to SQL tables.
- `Mapped[int]` / `Mapped[str]` / `Mapped[Optional[str]]`: Infers `INTEGER`, `VARCHAR`, and `NULL` vs `NOT NULL`.
- `relationship(..., cascade="all, delete-orphan")`: Links related objects in Python and deletes child rows when the parent is deleted.

---

## 2. Create an Engine (`create_engine`)
```python
from sqlalchemy import create_engine

engine = create_engine("sqlite://", echo=True)
```
- `Engine` manages database connections and a **Connection Pool**.
- `echo=True` logs all generated SQL statements to stdout.

---

## 3. Emit `CREATE TABLE` DDL (`create_all`)
```python
Base.metadata.create_all(engine)
```
- Checks if tables exist and emits `CREATE TABLE` statements for any missing tables.

---

## 4. Create Objects and Persist (`Session`, `add_all`, `commit`)
```python
from sqlalchemy.orm import Session

with Session(engine) as session:
    spongebob = User(
        name="spongebob",
        fullname="Spongebob Squarepants",
        addresses=[Address(email_address="spongebob@sqlalchemy.org")],
    )
    patrick = User(name="patrick", fullname="Patrick Star")
    session.add_all([spongebob, patrick])
    session.commit()
```
- `with Session(engine) as session:` ensures the session is closed after the block.
- `session.commit()` flushes pending `INSERT` statements and commits the transaction.

---

## 5. Simple `SELECT` (`select()`, `where()`, `scalars()`)
```python
from sqlalchemy import select

stmt = select(User).where(User.name.in_(["spongebob", "patrick"]))
for user in session.scalars(stmt):
    print(user)
```

---

## 6. `SELECT` with `JOIN`
```python
stmt = (
    select(Address)
    .join(Address.user)
    .where(User.name == "spongebob")
    .where(Address.email_address == "spongebob@sqlalchemy.org")
)
address = session.scalars(stmt).one()
```
- `.join(Address.user)` automatically builds the `JOIN ... ON` clause; chained `.where()` calls combine with `AND`.

---

## 7. Make Changes (Dirty Tracking & Lazy Load)
```python
stmt = select(User).where(User.name == "patrick")
patrick = session.scalars(stmt).one()
patrick.addresses.append(Address(email_address="patrickstar@sqlalchemy.org"))
session.commit()
```
- `Session` tracks attribute changes automatically and emits `UPDATE` / `INSERT` on `session.commit()`.

---

## 8. Deletes (`flush()`, `delete()`, `cascade`)
```python
session.delete(patrick)
session.commit()
```
- Marks `patrick` for deletion; with `cascade="all, delete-orphan"`, related `Address` rows are deleted first, then `User`.
