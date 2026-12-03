from difflib import SequenceMatcher

def extract_subtitle(main_title, title):
    if not main_title or not title:
        return None

    matcher = SequenceMatcher(None, main_title, title)
    differences = []

    for tag, i1, i2, j1, j2 in matcher.get_opcodes():
        if tag in ("insert", "replace"):
            differences.append(title[j1:j2].strip())

    return " ".join(filter(None, differences)) or None