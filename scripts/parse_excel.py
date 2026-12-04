#!/usr/bin/env python3
"""
Parses تجميع_بيانات_الأمهات_والآباء_والتلاميذ_2026_2027.xlsx into clean validated JSON
for scripts/import-excel-data.mjs without dropping or altering original class assignments.
"""
import json
import sys
import openpyxl

sys.stdout.reconfigure(encoding="utf-8")


def clean_str(val):
    if val is None:
        return None
    s = str(val).strip()
    if not s or s in ("—", "-", "None", "null"):
        return None
    return s


def main():
    if len(sys.argv) < 2:
        print("Usage: parse_excel.py <workbook_path>", file=sys.stderr)
        sys.exit(1)

    workbook_path = sys.argv[1]
    wb = openpyxl.load_workbook(workbook_path, data_only=True)

    ws_parents = wb["الأمهات والآباء وأبناؤهم"]
    ws_students = wb["جميع التلاميذ"]
    ws_reviews = wb["سجلات للمراجعة اليدوية"]
    ws_missing = wb["بيانات الوالدين مفقودة"]

    reviews_by_student = {}
    reviews_by_parent = {}
    manual_reviews = []

    for r in range(5, ws_reviews.max_row + 1):
        rev_id = clean_str(ws_reviews.cell(r, 1).value)
        if not rev_id or not rev_id.startswith("R-"):
            continue
        item = {
            "reviewId": rev_id,
            "priority": clean_str(ws_reviews.cell(r, 2).value),
            "category": clean_str(ws_reviews.cell(r, 3).value),
            "externalParentCode": clean_str(ws_reviews.cell(r, 4).value),
            "studentNumber": clean_str(ws_reviews.cell(r, 5).value),
            "studentName": clean_str(ws_reviews.cell(r, 6).value),
            "classCode": clean_str(ws_reviews.cell(r, 7).value),
            "details": clean_str(ws_reviews.cell(r, 9).value),
            "suggestedAction": clean_str(ws_reviews.cell(r, 10).value),
        }
        manual_reviews.append(item)
        if item["studentNumber"]:
            reviews_by_student.setdefault(item["studentNumber"], []).append(item)
        if item["externalParentCode"]:
            reviews_by_parent.setdefault(item["externalParentCode"], []).append(item)

    missing_parent_codes = set()
    for r in range(5, ws_missing.max_row + 1):
        sn = clean_str(ws_missing.cell(r, 2).value)
        if sn:
            missing_parent_codes.add(sn)

    parents = []
    for r in range(5, ws_parents.max_row + 1):
        pid = clean_str(ws_parents.cell(r, 1).value)
        ptype_ar = clean_str(ws_parents.cell(r, 2).value)
        if not pid or ptype_ar not in ("أم", "أب"):
            continue

        parent_type = "mother" if ptype_ar == "أم" else "father"
        full_name_ar = clean_str(ws_parents.cell(r, 3).value)
        full_name_fr = clean_str(ws_parents.cell(r, 4).value)
        cin = clean_str(ws_parents.cell(r, 5).value)
        phone = clean_str(ws_parents.cell(r, 6).value)
        address = clean_str(ws_parents.cell(r, 7).value)
        occupation = clean_str(ws_parents.cell(r, 8).value)
        other_info = clean_str(ws_parents.cell(r, 9).value)
        children_count = int(ws_parents.cell(r, 10).value or 0)
        record_status = clean_str(ws_parents.cell(r, 12).value)
        notes = clean_str(ws_parents.cell(r, 13).value)

        rev_items = reviews_by_parent.get(pid, [])
        combined_notes = []
        if notes:
            combined_notes.append(notes)
        for rv in rev_items:
            if rv["details"]:
                combined_notes.append(f"[{rv['priority']}] {rv['category']}: {rv['details']}")

        needs_review = bool(
            (record_status and record_status != "مؤكدة")
            or len(rev_items) > 0
            or not full_name_ar
        )

        # Fallback display name if Arabic name is absent in source Excel (e.g. M-254, M-256)
        display_name = full_name_ar or full_name_fr or (f"أم (ر.ب.و {cin})" if cin else pid)

        child_student_numbers = []
        for idx in range(4):
            sn = clean_str(ws_parents.cell(r, 15 + idx * 4).value)
            if sn:
                child_student_numbers.append(sn)

        parents.append(
            {
                "externalParentCode": pid,
                "parentType": parent_type,
                "parentTypeAr": ptype_ar,
                "fullNameAr": display_name,
                "hasOriginalArabicName": bool(full_name_ar),
                "fullNameFr": full_name_fr,
                "cin": cin,
                "phone": phone,
                "address": address,
                "occupation": occupation,
                "otherParentInfo": other_info,
                "expectedChildrenCount": children_count,
                "childStudentNumbers": child_student_numbers,
                "recordStatus": record_status,
                "needsReview": needs_review,
                "reviewNotes": " | ".join(combined_notes) if combined_notes else None,
            }
        )

    students = []
    for r in range(5, ws_students.max_row + 1):
        student_number = clean_str(ws_students.cell(r, 4).value)
        if not student_number:
            continue
        ext_pid = clean_str(ws_students.cell(r, 2).value)
        ptype_ar = clean_str(ws_students.cell(r, 3).value)
        is_missing_parents = (
            not ext_pid
            or ext_pid.startswith("MISSING")
            or student_number in missing_parent_codes
            or ptype_ar not in ("أم", "أب")
        )

        rev_items = reviews_by_student.get(student_number, [])
        review_notes_list = [
            f"[{rv['priority']}] {rv['category']}: {rv['details']}"
            for rv in rev_items
            if rv.get("details")
        ]

        students.append(
            {
                "studentNumber": student_number,
                "internalCode": clean_str(ws_students.cell(r, 5).value),
                "lastNameAr": clean_str(ws_students.cell(r, 6).value),
                "firstNameAr": clean_str(ws_students.cell(r, 7).value),
                "fullName": clean_str(ws_students.cell(r, 8).value),
                "levelName": clean_str(ws_students.cell(r, 9).value),
                "classCode": clean_str(ws_students.cell(r, 10).value),
                "classNumber": int(ws_students.cell(r, 11).value),
                "guardianshipType": clean_str(ws_students.cell(r, 12).value),
                "externalParentCode": None if is_missing_parents else ext_pid,
                "parentType": None if is_missing_parents else ("mother" if ptype_ar == "أم" else "father"),
                "missingParentInfo": is_missing_parents,
                "needsManualReview": is_missing_parents or len(rev_items) > 0,
                "manualReviewNotes": " | ".join(review_notes_list) if review_notes_list else None,
                "sourceFile": clean_str(ws_students.cell(r, 30).value),
            }
        )

    print(
        json.dumps(
            {
                "parents": parents,
                "students": students,
                "manualReviewsCount": len(manual_reviews),
            },
            ensure_ascii=False,
        )
    )


if __name__ == "__main__":
    main()
