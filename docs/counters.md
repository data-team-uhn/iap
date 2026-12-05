# Counters

**Module:** `modules/counters` · **Bundle:** `iap-counters` (start-order 25) · **API:**
`io.uhndata.iap.counters.api` (`SeriesCounter`)

A counter hands out the numbers of a named series, counting from 1, such as the serial
numbers the `assignSerialNumber` workflow task gives requests. Each number goes to one
caller only, even when two ask at the same moment.

```java
@Reference
private SeriesCounter counter;

long number = counter.next(resolver, "requests");   // 1, then 2, ...
```

## Series

| Series | Counted at |
|---|---|
| A name: letters, digits, hyphens and underscores | `/Counters/<name>` |
| None, the empty name | `/Counters` itself, which no name reaches |

A counter's `last` property holds the last number handed out. Any other name is refused
with an `IllegalArgumentException`.

## Taking a number

The number is taken in the resolver's changes, and handed out only once they are
committed. Two callers numbering at once would read the same `last` and write the same
next value, which Oak merges without a conflict, handing one number out twice. So each
also writes a random `claim` beside it: the two commits then conflict, and the caller
whose commit failed takes another number from a fresh view. The workflow engine does
this by running the delivery again.

The repository init creates `/Counters`. Only service users write there.
