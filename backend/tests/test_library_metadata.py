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
