# Templates

**Module:** `modules/templates` · **Bundle:** `iap-templates` (start-order 24) · **API:**
`io.uhndata.iap.templates.api` (`TextTemplates`, `TextTemplate`, `TemplateException`)

A template is text a deployment can edit, such as the subject and bodies of an email,
written in [Apache Velocity](https://velocity.apache.org/engine/devel/user-guide.html).
It is parsed once and filled in as often as needed, by any number of threads at once.

```java
@Reference
private TextTemplates templates;

TextTemplate greeting = templates.parse("greeting", "Dear ${name}");
greeting.render(Map.of("name", "Alice"));                 // Dear Alice
greeting.renderEscapingMarkup(Map.of("name", "A & B"));   // Dear A &amp; B
greeting.references();                                    // [name]
```

## Filling one in

| Method | Values put in |
|---|---|
| `render(values)` | As they are |
| `renderEscapingMarkup(values)` | Escaped for markup: `& < > " '`, leaving accented letters alone |

The template's own markup is never escaped. The map of values is copied, so `#set` and
`#foreach` never write into it.

**A variable that nobody supplied fails the template**, with a `TemplateException`
naming the template, the line and the column. Write `#if($note)` around a variable that
may be missing. A quiet reference, `$!{note}`, is only for a variable supplied as
`null`, and still fails for one nobody supplied.

## The sandbox

Templates are content, so they reach nothing but their values:

| What a template tries | What happens |
|---|---|
| `#include` or `#parse` a file | Nothing is found: the only resource loader is an empty in-memory one |
| `$x.getClass().getClassLoader()`, `getMethods()`, `forName(...)` | Refused by Velocity's `SecureUberspector` |
| `$x.getClass().getName()` | Allowed |

## What a template reads

`references()` lists the variables a template reads, each as written up to its first
call or index: `answers.startDate` for `$answers.startDate.format('d MMMM')`. Code that
offers templates a fixed set of names checks a template with it when the template is
saved, rather than waiting for the first render to fail.
