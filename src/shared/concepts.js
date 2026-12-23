// Skill nodes of the mastery map. Each node has a codex card (syntax, example, notes, pitfalls) and quick recall cards for drills.

export const SECTORS = [
  { id: 'retrieve', name: 'RETRIEVE', tier: 1 },
  { id: 'filter', name: 'FILTER', tier: 1 },
  { id: 'shape', name: 'SHAPE', tier: 2 },
  { id: 'aggregate', name: 'AGGREGATE', tier: 2 },
  { id: 'combine', name: 'COMBINE', tier: 3 },
  { id: 'nest', name: 'NEST', tier: 4 },
  { id: 'analyze', name: 'ANALYZE', tier: 5 },
  { id: 'write', name: 'WRITE', tier: 3 },
  { id: 'define', name: 'DEFINE', tier: 4 },
];

const C = (id, sector, name, deps, codex, recall = []) => ({ id, sector, name, deps, codex, recall });

export const CONCEPTS = [
  C('select', 'retrieve', 'SELECT *', [], {
    what: 'Read rows from a table. SELECT says what to return, FROM says where the rows come from.',
    syntax: 'SELECT *\nFROM table_name;',
    example: 'SELECT *\nFROM products;',
    notes: ['* means every column, in the order the table defines them.', 'Statements end with a semicolon. One statement alone does not need it.', 'Keywords are not case-sensitive: select = SELECT.'],
    pitfalls: ['SELECT * on a wide table in production code returns more data than needed. Name the columns.'],
  }, [
    { q: 'Which clause names the table the rows come from?', options: ['FROM', 'SELECT', 'WHERE', 'TABLE'], a: 0 },
    { q: 'What does * mean in SELECT *?', options: ['Every column', 'Every row', 'Every table', 'The first column'], a: 0 },
  ]),
  C('columns', 'retrieve', 'COLUMNS', ['select'], {
    what: 'Pick only the columns you need. List them after SELECT, separated by commas.',
    syntax: 'SELECT column_a, column_b\nFROM table_name;',
    example: 'SELECT name, city, country\nFROM customers;',
    notes: ['The result columns come out in the order you list them.', 'You can list the same column twice, or columns in any order.'],
    pitfalls: ['A missing comma turns the second name into an alias: SELECT name city returns one column called city.'],
  }, [
    { q: 'SELECT name city FROM customers returns how many columns?', options: ['1 (city is an alias)', '2', 'An error', '0'], a: 0 },
  ]),
  C('alias', 'retrieve', 'ALIASES', ['columns'], {
    what: 'Rename a result column (or a table) with AS. The data does not change, only its label.',
    syntax: 'SELECT column AS new_name\nFROM table_name AS t;',
    example: 'SELECT name AS product, price AS cost\nFROM products;',
    notes: ['Table aliases make joins shorter: FROM employees AS e.', 'Use double quotes for aliases with spaces: AS "unit price".'],
    pitfalls: ['A column alias cannot be used in WHERE of the same query (WHERE runs before SELECT).'],
  }, [
    { q: 'Can a SELECT alias be used in the WHERE clause of the same query?', options: ['No, WHERE runs before SELECT', 'Yes, always', 'Only with quotes', 'Only for numbers'], a: 0 },
  ]),
  C('distinct', 'retrieve', 'DISTINCT', ['columns'], {
    what: 'Remove duplicate rows from the result. Two rows are duplicates when every returned column is equal.',
    syntax: 'SELECT DISTINCT column\nFROM table_name;',
    example: 'SELECT DISTINCT country\nFROM customers;',
    notes: ['DISTINCT applies to the whole row, not to one column.', 'COUNT(DISTINCT col) counts the different values of one column.'],
    pitfalls: ['SELECT DISTINCT country, city keeps one row per country-and-city pair, so a country can appear many times.'],
  }, [
    { q: 'SELECT DISTINCT a, b removes rows that repeat…', options: ['the pair (a, b)', 'only a', 'only b', 'any value'], a: 0 },
  ]),
  C('orderby', 'retrieve', 'ORDER BY', ['columns'], {
    what: 'Sort the result. ASC is low to high (default), DESC is high to low. Add more columns to break ties.',
    syntax: 'SELECT ...\nFROM ...\nORDER BY column_a DESC, column_b ASC;',
    example: 'SELECT name, price\nFROM products\nORDER BY price DESC, name;',
    notes: ['Without ORDER BY the row order is not guaranteed, even if it looks stable.', 'You can sort by an alias or by a column you do not return.'],
    pitfalls: ['NULLs sort first in SQLite and MySQL ascending, but last in PostgreSQL ascending.'],
  }, [
    { q: 'What is the default sort direction?', options: ['ASC', 'DESC', 'Random', 'Insertion order'], a: 0 },
    { q: 'Without ORDER BY, the row order is…', options: ['not guaranteed', 'by primary key', 'alphabetical', 'by insert time'], a: 0 },
  ]),
  C('limit', 'retrieve', 'LIMIT', ['orderby'], {
    what: 'Return only the first N rows. OFFSET skips rows first. Use it with ORDER BY to get a top N.',
    syntax: 'SELECT ...\nFROM ...\nORDER BY ...\nLIMIT 10 OFFSET 20;',
    example: 'SELECT name, price\nFROM products\nORDER BY price\nLIMIT 5;',
    notes: ['SQL Server uses TOP n or OFFSET … FETCH NEXT n ROWS ONLY.', 'OFFSET 20 LIMIT 10 is page 3 when a page has 10 rows.'],
    pitfalls: ['LIMIT without ORDER BY returns any N rows, not the first or the best ones.'],
  }, [
    { q: 'Which rows does LIMIT 5 return without ORDER BY?', options: ['Any 5 rows', 'The 5 newest', 'The 5 lowest ids', 'The 5 largest'], a: 0 },
  ]),
  C('where', 'filter', 'WHERE', ['columns'], {
    what: 'Keep only the rows where a condition is true. Compare with =, <>, <, >, <=, >=.',
    syntax: 'SELECT ...\nFROM ...\nWHERE condition;',
    example: "SELECT name, price\nFROM products\nWHERE price > 500;",
    notes: ["Text values go in single quotes: status = 'cancelled'.", 'Not equal is <> (also != in most databases).'],
    pitfalls: ['Double quotes mean a column name in standard SQL, not text.'],
  }, [
    { q: 'Which quotes wrap a text value in standard SQL?', options: ["'single'", '"double"', '`backtick`', '[square]'], a: 0 },
  ]),
  C('logic', 'filter', 'AND · OR · NOT', ['where'], {
    what: 'Combine conditions. AND needs both, OR needs one, NOT flips a condition. Use parentheses to group.',
    syntax: 'WHERE (a = 1 OR a = 2)\n  AND NOT b = 3',
    example: "SELECT name, city\nFROM customers\nWHERE country = 'India' AND tier = 'gold';",
    notes: ['AND is evaluated before OR. Parentheses make your intent explicit.'],
    pitfalls: ["a = 1 OR a = 2 AND b = 3 means a = 1 OR (a = 2 AND b = 3)."],
  }, [
    { q: 'Which runs first without parentheses?', options: ['AND', 'OR', 'Left to right', 'NOT never runs first'], a: 0 },
  ]),
  C('inrange', 'filter', 'IN · BETWEEN', ['where'], {
    what: 'IN matches any value of a list. BETWEEN matches a range, both ends included.',
    syntax: "WHERE col IN ('a', 'b', 'c')\nWHERE col BETWEEN low AND high",
    example: "SELECT name, country\nFROM customers\nWHERE country IN ('UK', 'France', 'Germany');",
    notes: ['BETWEEN includes both ends.', 'NOT IN and NOT BETWEEN invert the test.'],
    pitfalls: ['NOT IN with a NULL in the list returns no rows at all.', "Dates with times: BETWEEN '2026-03-01' AND '2026-03-31' misses times later on the 31st."],
  }, [
    { q: 'Does BETWEEN 1 AND 5 include 5?', options: ['Yes', 'No', 'Only for integers', 'Only in PostgreSQL'], a: 0 },
  ]),
  C('like', 'filter', 'LIKE', ['where'], {
    what: 'Match text patterns. % matches any run of characters, _ matches exactly one.',
    syntax: "WHERE col LIKE 'abc%'\nWHERE col LIKE '%xyz'\nWHERE col LIKE '_b%'",
    example: "SELECT name\nFROM products\nWHERE name LIKE '%Pro%';",
    notes: ['SQLite LIKE ignores case for ASCII letters; PostgreSQL LIKE is case-sensitive (ILIKE is not).'],
    pitfalls: ["A leading % cannot use a normal index, so it scans the whole table."],
  }, [
    { q: "Which pattern matches values ending in '.com'?", options: ["'%.com'", "'.com%'", "'_.com'", "'*.com'"], a: 0 },
  ]),
  C('nulls', 'filter', 'NULL', ['where'], {
    what: 'NULL means unknown or missing. Test it with IS NULL / IS NOT NULL, never with =.',
    syntax: 'WHERE col IS NULL\nWHERE col IS NOT NULL',
    example: 'SELECT name, city\nFROM customers\nWHERE email IS NULL;',
    notes: ['Any comparison with NULL (=, <>, <) is unknown, so the row is not kept.', 'COUNT(col) skips NULLs; COUNT(*) does not.'],
    pitfalls: ['col = NULL is never true, so it returns no rows without any error.'],
  }, [
    { q: 'WHERE email = NULL returns…', options: ['no rows', 'rows without email', 'an error', 'every row'], a: 0 },
    { q: 'COUNT(email) counts…', options: ['rows where email is not NULL', 'every row', 'distinct emails', 'NULL emails'], a: 0 },
  ]),
  C('calc', 'shape', 'EXPRESSIONS', ['columns'], {
    what: 'Compute new values from columns with + - * / and functions like ROUND.',
    syntax: 'SELECT a * b AS product, ROUND(x, 2)\nFROM ...',
    example: 'SELECT id, quantity * unit_price AS line_total\nFROM order_items;',
    notes: ['Integer / integer is integer division in SQLite and PostgreSQL: 7 / 2 = 3. Use 7 / 2.0.'],
    pitfalls: ['Arithmetic with NULL gives NULL.'],
  }, [
    { q: 'In SQLite, what is 7 / 2?', options: ['3', '3.5', '4', 'An error'], a: 0 },
  ]),
  C('case', 'shape', 'CASE', ['where', 'calc'], {
    what: 'If-then-else inside a query. The first matching WHEN wins; ELSE covers the rest.',
    syntax: "CASE\n  WHEN cond1 THEN result1\n  WHEN cond2 THEN result2\n  ELSE other\nEND",
    example: "SELECT name,\n  CASE WHEN price < 50 THEN 'budget'\n       WHEN price < 300 THEN 'standard'\n       ELSE 'premium' END AS band\nFROM products;",
    notes: ['Without ELSE, unmatched rows get NULL.', 'CASE inside SUM() counts rows that match a condition.'],
    pitfalls: ['Order the WHEN tests from most specific to least specific.'],
  }, [
    { q: 'A CASE without ELSE returns what for unmatched rows?', options: ['NULL', '0', 'An error', 'Empty text'], a: 0 },
  ]),
  C('strings', 'shape', 'TEXT FUNCTIONS', ['calc'], {
    what: 'Join and change text: || joins, UPPER/LOWER change case, LENGTH counts, SUBSTR cuts, TRIM removes spaces.',
    syntax: "first || ' ' || last\nUPPER(x), LOWER(x), LENGTH(x)\nSUBSTR(x, start, len), TRIM(x), REPLACE(x, a, b)",
    example: "SELECT first_name || ' ' || last_name AS full_name\nFROM employees;",
    notes: ['MySQL joins text with CONCAT(a, b) instead of ||.', 'SUBSTR starts at position 1.'],
    pitfalls: ["'a' || NULL is NULL. Wrap with COALESCE when a part can be missing."],
  }, [
    { q: 'In SQLite and PostgreSQL, which operator joins text?', options: ['||', '+', '&', '.'], a: 0 },
  ]),
  C('dates', 'shape', 'DATES', ['calc'], {
    what: "Work with dates. SQLite stores them as text 'YYYY-MM-DD' and has date(), strftime() and julianday().",
    syntax: "strftime('%Y', d)        -- year\ndate(d, '+7 days')\njulianday(a) - julianday(b)  -- days between",
    example: "SELECT COUNT(*)\nFROM orders\nWHERE strftime('%Y', ordered_at) = '2025';",
    notes: ["PostgreSQL: EXTRACT(YEAR FROM d), d + INTERVAL '7 days', b - a.", 'ISO text dates sort and compare correctly as text.'],
    pitfalls: ['strftime returns text: compare with \'2025\', not 2025.'],
  }, [
    { q: "strftime('%Y', '2025-04-02') returns…", options: ["the text '2025'", 'the number 2025', 'a date', 'NULL'], a: 0 },
  ]),
  C('coalesce', 'shape', 'COALESCE', ['nulls'], {
    what: 'Return the first value that is not NULL. Use it to fill gaps with a default.',
    syntax: "COALESCE(col, 'default')",
    example: "SELECT name, COALESCE(email, 'no-email') AS contact\nFROM customers;",
    notes: ['NULLIF(a, b) is the opposite: it returns NULL when a = b (handy against division by zero).'],
    pitfalls: ['All arguments should have the same type.'],
  }, [
    { q: "COALESCE(NULL, NULL, 'x', 'y') returns…", options: ["'x'", "'y'", 'NULL', 'an error'], a: 0 },
  ]),
  C('aggregates', 'aggregate', 'AGGREGATES', ['where'], {
    what: 'Fold many rows into one value: COUNT, SUM, AVG, MIN, MAX.',
    syntax: 'SELECT COUNT(*), SUM(x), AVG(x), MIN(x), MAX(x)\nFROM ...',
    example: 'SELECT MIN(price), MAX(price), ROUND(AVG(price), 2)\nFROM products;',
    notes: ['COUNT(*) counts rows; COUNT(col) counts non-NULL values.', 'Aggregates ignore NULLs (except COUNT(*)).'],
    pitfalls: ['Aggregates cannot be used in WHERE; use HAVING after GROUP BY.'],
  }, [
    { q: 'Which aggregate counts rows including NULLs?', options: ['COUNT(*)', 'COUNT(col)', 'SUM(1) only', 'AVG(*)'], a: 0 },
  ]),
  C('groupby', 'aggregate', 'GROUP BY', ['aggregates', 'orderby'], {
    what: 'Split rows into groups that share a value, then aggregate each group into one row.',
    syntax: 'SELECT key, COUNT(*)\nFROM ...\nGROUP BY key;',
    example: 'SELECT country, COUNT(*) AS customers\nFROM customers\nGROUP BY country\nORDER BY customers DESC, country;',
    notes: ['Every selected column must be in GROUP BY or inside an aggregate.', 'GROUP BY a, b makes one group per (a, b) pair.'],
    pitfalls: ['SQLite and MySQL may accept a bare column that is not grouped and return a random value from the group.'],
  }, [
    { q: 'A column in SELECT that is not in GROUP BY must be…', options: ['inside an aggregate', 'sorted', 'aliased', 'NOT NULL'], a: 0 },
  ]),
  C('having', 'aggregate', 'HAVING', ['groupby'], {
    what: 'Filter groups after aggregation. WHERE filters rows before grouping, HAVING filters the groups.',
    syntax: 'SELECT key, COUNT(*)\nFROM ...\nGROUP BY key\nHAVING COUNT(*) > 5;',
    example: 'SELECT customer_id, COUNT(*) AS orders\nFROM orders\nGROUP BY customer_id\nHAVING COUNT(*) > 5;',
    notes: ['Logical order: FROM → WHERE → GROUP BY → HAVING → SELECT → ORDER BY → LIMIT.'],
    pitfalls: ['WHERE COUNT(*) > 5 is an error: there are no groups yet when WHERE runs.'],
  }, [
    { q: 'Which clause filters groups after aggregation?', options: ['HAVING', 'WHERE', 'GROUP BY', 'ORDER BY'], a: 0 },
    { q: 'Logical order: which runs first?', options: ['WHERE', 'HAVING', 'SELECT', 'ORDER BY'], a: 0 },
  ]),
  C('join', 'combine', 'INNER JOIN', ['where'], {
    what: 'Combine rows of two tables where a condition matches, usually a foreign key equal to a primary key.',
    syntax: 'SELECT a.x, b.y\nFROM a\nJOIN b ON b.a_id = a.id;',
    example: 'SELECT p.name, c.name AS category\nFROM products AS p\nJOIN categories AS c ON c.id = p.category_id;',
    notes: ['JOIN means INNER JOIN: rows without a match on either side disappear.', 'Qualify columns (p.name) when both tables have the same column name.'],
    pitfalls: ['Forgetting ON (or a wrong ON) multiplies rows: every row pairs with every row.'],
  }, [
    { q: 'An INNER JOIN keeps rows that…', options: ['match on both sides', 'exist on the left', 'exist on either side', 'do not match'], a: 0 },
  ]),
  C('leftjoin', 'combine', 'LEFT JOIN', ['join', 'nulls'], {
    what: 'Keep every row of the left table; columns of the right table are NULL where nothing matches.',
    syntax: 'SELECT a.x, b.y\nFROM a\nLEFT JOIN b ON b.a_id = a.id;',
    example: 'SELECT c.name\nFROM customers AS c\nLEFT JOIN orders AS o ON o.customer_id = c.id\nWHERE o.id IS NULL;',
    notes: ['LEFT JOIN + WHERE right.id IS NULL finds rows without a match (anti-join).', 'COUNT(right.id) counts matches; COUNT(*) would count 1 for unmatched rows.'],
    pitfalls: ['A WHERE test on a right-table column (other than IS NULL) turns the LEFT JOIN back into an INNER JOIN. Put it in ON instead.'],
  }, [
    { q: 'For an unmatched left row, right-table columns are…', options: ['NULL', 'dropped', '0', 'copied from the left'], a: 0 },
  ]),
  C('selfjoin', 'combine', 'SELF JOIN', ['join', 'alias'], {
    what: 'Join a table to itself, for example an employee to their manager. Aliases tell the two copies apart.',
    syntax: 'SELECT e.name, m.name AS manager\nFROM employees AS e\nJOIN employees AS m ON m.id = e.manager_id;',
    example: "SELECT e.first_name, m.first_name AS manager\nFROM employees AS e\nJOIN employees AS m ON m.id = e.manager_id;",
    notes: ['Use LEFT JOIN to keep the people without a manager.'],
    pitfalls: ['Without aliases the column names are ambiguous.'],
  }, [
    { q: 'What is required to join a table to itself?', options: ['Two different aliases', 'A view', 'A UNION', 'A primary key'], a: 0 },
  ]),
  C('multijoin', 'combine', 'MULTI JOIN', ['join'], {
    what: 'Chain joins to walk across several tables. Each JOIN adds one table and its ON condition.',
    syntax: 'FROM a\nJOIN b ON b.a_id = a.id\nJOIN c ON c.id = b.c_id',
    example: "SELECT c.name, p.name, oi.quantity\nFROM orders AS o\nJOIN customers AS c ON c.id = o.customer_id\nJOIN order_items AS oi ON oi.order_id = o.id\nJOIN products AS p ON p.id = oi.product_id\nWHERE o.status = 'processing';",
    notes: ['The same table can join twice under two aliases (origin and destination planets).'],
    pitfalls: ['Joining two independent child tables (items and reviews) multiplies rows.'],
  }, [
    { q: 'To use planets as origin and as destination in one query, you need…', options: ['the table twice with two aliases', 'a UNION', 'a subquery only', 'GROUP BY'], a: 0 },
  ]),
  C('setops', 'combine', 'UNION · EXCEPT', ['columns'], {
    what: 'Stack results vertically. UNION removes duplicates, UNION ALL keeps them, INTERSECT keeps common rows, EXCEPT removes rows of the second query.',
    syntax: 'SELECT x FROM a\nUNION\nSELECT x FROM b;',
    example: 'SELECT customer_id FROM orders\nEXCEPT\nSELECT customer_id FROM reviews;',
    notes: ['Both sides need the same number of columns with compatible types.', 'MySQL before 8.0.31 has no INTERSECT or EXCEPT.'],
    pitfalls: ['UNION sorts and removes duplicates, so it is slower than UNION ALL.'],
  }, [
    { q: 'Which keeps duplicate rows?', options: ['UNION ALL', 'UNION', 'INTERSECT', 'EXCEPT'], a: 0 },
  ]),
  C('subquery', 'nest', 'SUBQUERY', ['aggregates', 'where'], {
    what: 'A query inside another. A scalar subquery returns one value; with IN it returns a list.',
    syntax: 'WHERE x > (SELECT AVG(x) FROM t)\nWHERE id IN (SELECT a_id FROM b WHERE ...)',
    example: 'SELECT name, price\nFROM products\nWHERE price > (SELECT AVG(price) FROM products);',
    notes: ['The inner query runs first (logically) and feeds its value or list to the outer query.'],
    pitfalls: ['A scalar subquery that returns more than one row is an error in most databases.'],
  }, [
    { q: 'WHERE price > (SELECT AVG(price) FROM products) compares with…', options: ['one value', 'a list', 'a table', 'each group'], a: 0 },
  ]),
  C('derived', 'nest', 'DERIVED TABLE', ['subquery', 'groupby'], {
    what: 'Use a subquery in FROM as if it were a table. Give it an alias.',
    syntax: 'SELECT AVG(n)\nFROM (SELECT key, COUNT(*) AS n FROM t GROUP BY key) AS per_key;',
    example: 'SELECT ROUND(AVG(n), 2)\nFROM (\n  SELECT customer_id, COUNT(*) AS n\n  FROM orders\n  GROUP BY customer_id\n) AS per_customer;',
    notes: ['Handy for an aggregate of an aggregate (average of counts).'],
    pitfalls: ['PostgreSQL and MySQL require an alias for a derived table.'],
  }, [
    { q: 'An average of per-customer counts needs…', options: ['a derived table or CTE', 'AVG(COUNT(*))', 'HAVING', 'DISTINCT'], a: 0 },
  ]),
  C('exists', 'nest', 'EXISTS', ['subquery', 'join'], {
    what: 'Test whether a correlated subquery returns any row. NOT EXISTS tests that it returns none.',
    syntax: 'WHERE EXISTS (\n  SELECT 1 FROM b WHERE b.a_id = a.id\n)',
    example: 'SELECT p.name\nFROM products AS p\nWHERE EXISTS (\n  SELECT 1 FROM reviews AS r\n  WHERE r.product_id = p.id AND r.rating = 5\n);',
    notes: ['The subquery refers to the outer row (correlated).', 'NOT EXISTS is safe with NULLs, unlike NOT IN.'],
    pitfalls: ['SELECT 1 or SELECT * inside EXISTS makes no difference.'],
  }, [
    { q: 'With NULLs in the list, which is safer for "has no match"?', options: ['NOT EXISTS', 'NOT IN', 'Both the same', '<> ALL'], a: 0 },
  ]),
  C('cte', 'nest', 'WITH (CTE)', ['derived'], {
    what: 'Name a subquery up front with WITH, then use it like a table. Reads top to bottom.',
    syntax: 'WITH name AS (\n  SELECT ...\n)\nSELECT ... FROM name;',
    example: 'WITH totals AS (\n  SELECT o.customer_id, SUM(oi.quantity * oi.unit_price) AS spent\n  FROM orders AS o\n  JOIN order_items AS oi ON oi.order_id = o.id\n  GROUP BY o.customer_id\n)\nSELECT c.name, ROUND(t.spent, 2)\nFROM totals AS t\nJOIN customers AS c ON c.id = t.customer_id\nWHERE t.spent > 3000;',
    notes: ['Several CTEs: WITH a AS (...), b AS (...) SELECT ...', 'A later CTE can read an earlier one.'],
    pitfalls: ['A CTE exists only for the one statement that follows it.'],
  }, [
    { q: 'How long does a CTE exist?', options: ['For the one statement', 'For the session', 'Until dropped', 'Forever'], a: 0 },
  ]),
  C('recursive', 'nest', 'RECURSIVE CTE', ['cte'], {
    what: 'A CTE that refers to itself: an anchor query, UNION ALL, then a step that reads the previous rows. Walks trees and generates series.',
    syntax: 'WITH RECURSIVE r(id) AS (\n  SELECT start_id            -- anchor\n  UNION ALL\n  SELECT t.id FROM t JOIN r ON t.parent_id = r.id  -- step\n)\nSELECT * FROM r;',
    example: 'WITH RECURSIVE team(id) AS (\n  SELECT id FROM employees WHERE manager_id = 2\n  UNION ALL\n  SELECT e.id FROM employees AS e JOIN team ON e.manager_id = team.id\n)\nSELECT COUNT(*) FROM team;',
    notes: ['The step must eventually return no rows, or the query runs forever.'],
    pitfalls: ['A cycle in the data (a manages b manages a) loops forever with UNION ALL.'],
  }, [
    { q: 'A recursive CTE stops when…', options: ['the step returns no new rows', 'it reaches 100 rows', 'the anchor is empty', 'ORDER BY is reached'], a: 0 },
  ]),
  C('rank', 'analyze', 'RANKING', ['orderby', 'groupby'], {
    what: 'Window functions number rows without collapsing them. PARTITION BY restarts the count per group.',
    syntax: 'ROW_NUMBER() OVER (PARTITION BY g ORDER BY x DESC)\nRANK()  -- ties share, gaps follow\nDENSE_RANK()  -- ties share, no gaps',
    example: 'SELECT first_name, department_id, salary,\n  RANK() OVER (PARTITION BY department_id ORDER BY salary DESC) AS pos\nFROM employees\nWHERE department_id IS NOT NULL;',
    notes: ['Window functions run after WHERE/GROUP BY/HAVING, so filter on them in an outer query or CTE.'],
    pitfalls: ['WHERE ROW_NUMBER() OVER (...) <= 3 is an error. Wrap it.'],
  }, [
    { q: 'Ties 100, 100, 90: what does RANK() give the 90?', options: ['3', '2', '1', 'NULL'], a: 0 },
    { q: 'Ties 100, 100, 90: what does DENSE_RANK() give the 90?', options: ['2', '3', '1', 'NULL'], a: 0 },
  ]),
  C('winagg', 'analyze', 'WINDOW AGGREGATES', ['rank'], {
    what: 'SUM/AVG/COUNT OVER (...) add a group value or a running total to every row.',
    syntax: 'SUM(x) OVER (ORDER BY d)              -- running total\nAVG(x) OVER (PARTITION BY g)        -- group average on each row',
    example: 'SELECT first_name, department_id, salary,\n  ROUND(AVG(salary) OVER (PARTITION BY department_id), 2) AS dept_avg\nFROM employees;',
    notes: ['With ORDER BY inside OVER the frame is "start to current row" by default: a running total.'],
    pitfalls: ['Rows with equal ORDER BY values share the same running total unless you add a tie-breaker.'],
  }, [
    { q: 'SUM(x) OVER (ORDER BY d) computes…', options: ['a running total', 'one total for all', 'the max', 'a rank'], a: 0 },
  ]),
  C('laglead', 'analyze', 'LAG · LEAD', ['winagg'], {
    what: 'Read a value from the previous (LAG) or next (LEAD) row in the window order.',
    syntax: 'LAG(x) OVER (ORDER BY d)\nLEAD(x, 1, default) OVER (PARTITION BY g ORDER BY d)',
    example: 'SELECT id, departed_on,\n  LAG(departed_on) OVER (ORDER BY departed_on, id) AS previous\nFROM flights\nWHERE ship_id = 1;',
    notes: ['The first row has no previous row, so LAG returns NULL (or the default).'],
    pitfalls: ['Without PARTITION BY, LAG crosses group borders.'],
  }, [
    { q: 'LAG on the first row of the window returns…', options: ['NULL (or the default)', '0', 'the same row', 'an error'], a: 0 },
  ]),
  C('insert', 'write', 'INSERT', ['columns'], {
    what: 'Add new rows. Name the columns, then give VALUES in the same order (or use a SELECT).',
    syntax: "INSERT INTO t (a, b)\nVALUES (1, 'x'), (2, 'y');",
    example: "INSERT INTO categories (id, name, parent_id)\nVALUES (13, 'Garden', 5);",
    notes: ['Columns you leave out get their DEFAULT (or NULL).', 'INSERT INTO t (cols) SELECT ... copies rows from a query.'],
    pitfalls: ['Without a column list you must give every column in table order.'],
  }, [
    { q: 'A column left out of INSERT gets…', options: ['its DEFAULT or NULL', '0', 'an error always', 'the previous value'], a: 0 },
  ]),
  C('update', 'write', 'UPDATE', ['where'], {
    what: 'Change values in existing rows. SET says the new values, WHERE says which rows.',
    syntax: 'UPDATE t\nSET a = 1, b = b * 1.1\nWHERE condition;',
    example: 'UPDATE products\nSET price = ROUND(price * 1.10, 2)\nWHERE category_id = 9;',
    notes: ['The right side can use the old value: SET stock = stock - 1.'],
    pitfalls: ['UPDATE without WHERE changes every row.'],
  }, [
    { q: 'UPDATE products SET price = 0 (no WHERE) changes…', options: ['every row', 'no row', 'the first row', 'an error'], a: 0 },
  ]),
  C('delete', 'write', 'DELETE', ['where'], {
    what: 'Remove rows that match WHERE.',
    syntax: 'DELETE FROM t\nWHERE condition;',
    example: 'DELETE FROM reviews\nWHERE rating = 1;',
    notes: ['Run the same WHERE with SELECT first to see what will go.', 'Foreign keys can block or cascade a delete.'],
    pitfalls: ['DELETE without WHERE empties the table.'],
  }, [
    { q: 'Safest habit before a DELETE?', options: ['SELECT with the same WHERE', 'Add LIMIT', 'Use DISTINCT', 'Sort first'], a: 0 },
  ]),
  C('transaction', 'write', 'TRANSACTIONS', ['update', 'insert'], {
    what: 'Group statements so they all apply or none do. BEGIN starts, COMMIT saves, ROLLBACK undoes.',
    syntax: 'BEGIN;\n  UPDATE ...;\n  UPDATE ...;\nCOMMIT;',
    example: 'BEGIN;\nUPDATE products SET stock = stock - 5 WHERE id = 1;\nUPDATE products SET stock = stock + 5 WHERE id = 2;\nCOMMIT;',
    notes: ['ACID: atomic, consistent, isolated, durable.', 'ROLLBACK instead of COMMIT throws the changes away.'],
    pitfalls: ['In MySQL, DDL (CREATE, ALTER) commits the open transaction.'],
  }, [
    { q: 'Which statement undoes the open transaction?', options: ['ROLLBACK', 'COMMIT', 'UNDO', 'REVERT'], a: 0 },
  ]),
  C('create', 'define', 'CREATE TABLE', ['insert'], {
    what: 'Define a new table: its columns, their types and their rules.',
    syntax: 'CREATE TABLE t (\n  id INTEGER PRIMARY KEY,\n  name TEXT NOT NULL,\n  created_on TEXT\n);',
    example: 'CREATE TABLE wishlist (\n  id INTEGER PRIMARY KEY,\n  customer_id INTEGER NOT NULL,\n  product_id INTEGER NOT NULL,\n  added_on TEXT\n);',
    notes: ['SQLite types: INTEGER, REAL, TEXT, BLOB, NUMERIC. PostgreSQL has many more (varchar, timestamp, jsonb…).', 'DROP TABLE t removes it; ALTER TABLE t ADD COLUMN c TYPE adds a column.'],
    pitfalls: ['CREATE TABLE fails if the table exists; add IF NOT EXISTS.'],
  }, [
    { q: 'Which keyword avoids an error when the table already exists?', options: ['IF NOT EXISTS', 'OR REPLACE', 'UNIQUE', 'DEFAULT'], a: 0 },
  ]),
  C('constraints', 'define', 'CONSTRAINTS', ['create'], {
    what: 'Rules the database enforces: PRIMARY KEY, NOT NULL, UNIQUE, CHECK, FOREIGN KEY, DEFAULT.',
    syntax: 'col INTEGER NOT NULL CHECK (col > 0)\ncol TEXT UNIQUE\ncol INTEGER REFERENCES other(id)',
    example: 'CREATE TABLE coupons (\n  code TEXT PRIMARY KEY,\n  percent INTEGER NOT NULL CHECK (percent BETWEEN 1 AND 90),\n  expires_on TEXT\n);',
    notes: ['A primary key is unique and not null; it identifies the row.', 'SQLite checks foreign keys only after PRAGMA foreign_keys = ON.'],
    pitfalls: ['UNIQUE allows several NULLs in most databases.'],
  }, [
    { q: 'Which constraint rejects percent = 95 when the rule is 1–90?', options: ['CHECK', 'UNIQUE', 'NOT NULL', 'DEFAULT'], a: 0 },
  ]),
  C('index', 'define', 'INDEXES', ['create'], {
    what: 'An index is a sorted lookup structure that makes searching, joining and sorting on its columns fast.',
    syntax: 'CREATE INDEX idx_name ON t (col);\nCREATE UNIQUE INDEX ...',
    example: 'CREATE INDEX idx_orders_customer ON orders (customer_id);',
    notes: ['Index the foreign-key columns you join on.', 'EXPLAIN QUERY PLAN shows whether SQLite uses the index (see the PLAN tab).'],
    pitfalls: ['Every index slows INSERT/UPDATE a little and takes space.'],
  }, [
    { q: 'An index mainly speeds up…', options: ['lookups, joins and sorting', 'inserts', 'deletes of all rows', 'backups'], a: 0 },
  ]),
  C('view', 'define', 'VIEWS', ['create', 'join'], {
    what: 'A view is a saved SELECT you query like a table. It stores the query, not the rows.',
    syntax: 'CREATE VIEW v AS\nSELECT ...;',
    example: 'CREATE VIEW customer_orders AS\nSELECT c.name, COUNT(o.id) AS orders_count\nFROM customers AS c\nLEFT JOIN orders AS o ON o.customer_id = c.id\nGROUP BY c.id, c.name;',
    notes: ['DROP VIEW v removes it.', 'Materialized views (PostgreSQL) do store rows and need REFRESH.'],
    pitfalls: ['A view runs its query every time you read it.'],
  }, [
    { q: 'A normal view stores…', options: ['the query', 'a copy of the rows', 'an index', 'nothing'], a: 0 },
  ]),
];

export const conceptById = id => CONCEPTS.find(c => c.id === id);
export const sectorOf = id => SECTORS.find(s => s.id === (conceptById(id) || {}).sector);

export const CLAUSE_CONCEPT = {
  SELECT: 'columns', FROM: 'select', JOIN: 'join', WHERE: 'where', GROUPBY: 'groupby', HAVING: 'having', ORDERBY: 'orderby', LIMIT: 'limit',
  WITH: 'cte', UNION: 'setops', INSERT: 'insert', VALUES: 'insert', UPDATE: 'update', SET: 'update', DELETE: 'delete', CREATE: 'create',
};
