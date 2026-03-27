"""Template rendering with {{variable}} placeholders."""
import html
import re
from typing import Any


def render_template(template_or_inline: Any, variables: dict[str, str]) -> tuple[str, str]:
    """
    Replace {{variable_name}} placeholders in subject and body.
    HTML-escape variable values in body. Validate required variables.

    Args:
        template_or_inline: Object with subject_template and body_html attributes
        variables: Dict of variable name -> value

    Returns:
        Tuple of (subject_rendered, body_html_rendered)

    Raises:
        ValueError: If required variables are missing
    """
    subject_tpl = getattr(template_or_inline, "subject_template", "") or ""
    body_tpl = getattr(template_or_inline, "body_html", "") or ""

    # Extract required variables from templates
    pattern = r"\{\{(\w+)\}\}"
    required = set(re.findall(pattern, subject_tpl + body_tpl))
    missing = required - set(variables.keys())
    if missing:
        raise ValueError(f"Missing required variables: {sorted(missing)}")

    def replace_fn(m: re.Match) -> str:
        key = m.group(1)
        val = variables.get(key, "")
        return str(val)

    subject = re.sub(pattern, replace_fn, subject_tpl)

    def replace_fn_escaped(m: re.Match) -> str:
        key = m.group(1)
        val = variables.get(key, "")
        return html.escape(str(val))

    body_html = re.sub(pattern, replace_fn_escaped, body_tpl)

    return subject, body_html
