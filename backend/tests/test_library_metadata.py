from unittest import TestCase
from pydantic import ValidationError
from catalog_routes import LibraryForm

class LibraryMetadataTests(TestCase):
    def test_book_levels_and_nonbook_metadata(self):
        common=dict(title="Math book",subject="Math",discipline="Mix")
        for level in ("Beginner","Intermediate","Advance"):
            self.assertEqual(LibraryForm(**common,kind="book",level=level).level,level)
        for level in ("","Unknown","School"):
            with self.assertRaises(ValidationError):
                LibraryForm(**common,kind="book",level=level)
        with self.assertRaises(ValidationError):
            LibraryForm(**common,kind="book")
        for kind in ("booklet","magazine","training"):
            self.assertEqual(LibraryForm(**common,kind=kind).level,"")
            self.assertEqual(LibraryForm(**common,kind=kind,level="Advance").level,"")


    def test_source_and_language_metadata(self):
        common = dict(title="Physics notes", subject="Physics", discipline="Mechanics", kind="training")
        valid = LibraryForm(**common, language="sq", source_url="https://qsha.gov.al/olimpiadat/")
        self.assertEqual(valid.language, "sq")
        self.assertEqual(valid.source_url, "https://qsha.gov.al/olimpiadat/")
        self.assertIsNone(LibraryForm(**common, source_url="").source_url)
        for bad in ("http://example.com", "javascript:alert(1)", "https://user:secret@example.com", "/internal"):
            with self.assertRaises(ValidationError):
                LibraryForm(**common, source_url=bad)
        with self.assertRaises(ValidationError):
            LibraryForm(**common, language="xx")

    def test_linked_material_visibility_and_pdf_isolation(self):
        from sqlalchemy import create_engine
        from sqlalchemy.orm import Session
        from fastapi import HTTPException
        from models import User, LibraryDocument, LibraryFile
        from catalog_routes import list_documents, write_document, readable_document, external_source
        import json

        engine = create_engine("sqlite:///:memory:")
        try:
            for model in (User, LibraryDocument, LibraryFile):
                model.__table__.create(engine)
            with Session(engine) as db:
                staff = User(username="staff", email="staff@example.invalid", password_hash="synthetic", role="admin")
                db.add(staff)
                db.commit()
                data = LibraryForm(title="Official resource", subject="Physics", kind="booklet",
                                   discipline="Mechanics", source_url="https://example.com/book.pdf", language="sq")
                result = write_document(data, None, None, staff.id, db, None)
                self.assertTrue(result["available"])
                self.assertFalse(result["has_file"])
                self.assertEqual(result["language"], "sq")
                public = list_documents(db, visible_only=True)
                self.assertEqual(len(public), 1)
                self.assertTrue(public[0]["is_external"])
                self.assertIsNone(public[0]["source_url"])
                self.assertEqual(json.loads(external_source(result["id"],staff,db).body)["url"], data.source_url)
                with self.assertRaises(HTTPException) as caught:
                    readable_document(result["id"], staff, db)
                self.assertEqual(caught.exception.status_code, 404)
                hidden = data.model_copy(update={"visible": False})
                write_document(hidden, None, None, staff.id, db, result["id"])
                self.assertEqual(list_documents(db, visible_only=True), [])
                with self.assertRaises(HTTPException):
                    external_source(result["id"], staff, db)
                self.assertEqual(len(list_documents(db)), 1)
        finally:
            engine.dispose()
