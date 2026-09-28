# InfiniteScroll — Usage

`loadMore` is a contract-declared function prop, not an event. Bind it to a Promise-safe page
method expression such as `"{{ loadMore }}"`; do not generate `events.loadMore`.
