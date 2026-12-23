// Built-in databases. Each one is generated from a fixed seed, so every copy holds the same rows.
// build(id, { reverse }) returns the SQL script; reverse inserts the rows in the opposite order (used by checks for tie detection).

function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function kit(seed) {
  const r = rng(seed);
  const int = (a, b) => a + Math.floor(r() * (b - a + 1));
  const pick = arr => arr[Math.floor(r() * arr.length)];
  const chance = p => r() < p;
  const weighted = pairs => {
    const total = pairs.reduce((s, [, w]) => s + w, 0);
    let x = r() * total;
    for (const [v, w] of pairs) { if ((x -= w) < 0) return v; }
    return pairs[pairs.length - 1][0];
  };
  const day = (from, to) => {
    const a = Date.parse(from + 'T00:00:00Z'), b = Date.parse(to + 'T00:00:00Z');
    return new Date(a + Math.floor(r() * ((b - a) / 86400000 + 1)) * 86400000).toISOString().slice(0, 10);
  };
  const shuffle = arr => { const a = arr.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  return { r, int, pick, chance, weighted, day, shuffle };
}

const addDays = (d, n) => new Date(Date.parse(d + 'T00:00:00Z') + n * 86400000).toISOString().slice(0, 10);
const money = x => Math.round(x * 100) / 100;

function lit(v) {
  if (v === null || v === undefined) return 'NULL';
  if (typeof v === 'number') return String(v);
  return "'" + String(v).replace(/'/g, "''") + "'";
}

function inserts(table, cols, rows, reverse) {
  const list = reverse ? rows.slice().reverse() : rows;
  const out = [];
  for (let i = 0; i < list.length; i += 200) {
    const chunk = list.slice(i, i + 200).map(row => '(' + cols.map(c => lit(row[c])).join(', ') + ')');
    out.push(`INSERT INTO ${table} (${cols.join(', ')}) VALUES\n${chunk.join(',\n')};`);
  }
  return out.join('\n');
}

const FIRST = ['Aarav', 'Diya', 'Kabir', 'Meera', 'Rohan', 'Isha', 'Vikram', 'Anaya', 'Arjun', 'Saanvi', 'Leo', 'Mia', 'Noah', 'Emma', 'Liam', 'Olivia', 'Lucas', 'Sofia', 'Hugo', 'Chloe',
  'Felix', 'Clara', 'Jonas', 'Lena', 'Yuki', 'Haruto', 'Aiko', 'Ren', 'Zara', 'Omar', 'Nadia', 'Ivan', 'Elena', 'Mateo', 'Lucia', 'Ethan', 'Grace', 'Ravi', 'Priya', 'Tara'];
const LAST = ['Sharma', 'Patel', 'Iyer', 'Kapoor', 'Mehta', 'Rao', 'Nair', 'Joshi', 'Smith', 'Brown', 'Taylor', 'Wilson', 'Evans', 'Muller', 'Schmidt', 'Weber', 'Dubois', 'Martin',
  'Bernard', 'Tanaka', 'Sato', 'Suzuki', 'Kim', 'Novak', 'Rossi', 'Garcia', 'Lopez', 'Khan', 'Silva', 'Costa'];

function names(k, n) {
  const seen = new Set();
  const out = [];
  while (out.length < n) {
    const f = k.pick(FIRST), l = k.pick(LAST);
    if (seen.has(f + l)) continue;
    seen.add(f + l);
    out.push([f, l]);
  }
  return out;
}

function market(reverse) {
  const k = kit(20261126);
  const categories = [
    [1, 'Electronics', null], [2, 'Audio', 1], [3, 'Computers', 1], [4, 'Phones', 1], [5, 'Home', null], [6, 'Kitchen', 5],
    [7, 'Furniture', 5], [8, 'Outdoor', null], [9, 'Books', null], [10, 'Toys', null], [11, 'Fashion', null], [12, 'Shoes', 11],
  ].map(([id, name, parent_id]) => ({ id, name, parent_id }));
  const catalog = {
    1: [['Smart Watch', 180, 320], ['Action Cam', 220, 410], ['VR Visor', 380, 640]],
    2: [['Pulse Headphones', 90, 260], ['Echo Buds', 60, 140], ['Bass Cube Speaker', 70, 190], ['Studio Monitor', 240, 520], ['Vinyl Deck', 300, 700], ['Sound Bar X', 150, 380]],
    3: [['Nova Laptop 14', 900, 1400], ['Nova Laptop 16', 1300, 1900], ['Quantum Desktop', 1100, 2400], ['Arc Keyboard', 60, 160], ['Glide Mouse', 25, 80], ['Ultra Monitor 27', 280, 560], ['Dock Hub', 45, 120]],
    4: [['Photon Phone', 520, 820], ['Photon Phone Max', 880, 1250], ['Lumen Tab', 410, 690], ['Charge Pad', 20, 55], ['Armor Case', 12, 35]],
    5: [['Air Purifier', 140, 330], ['Robot Vacuum', 260, 610]],
    6: [['Chef Knife Set', 70, 190], ['Cast Iron Pan', 35, 85], ['Espresso Pro', 340, 780], ['Smart Kettle', 45, 110], ['Blender 900', 80, 210], ['Rice Cooker', 40, 120]],
    7: [['Oak Desk', 260, 640], ['Mesh Chair', 140, 420], ['Floor Lamp', 45, 140], ['Book Shelf', 90, 230], ['Lounge Sofa', 600, 1500]],
    8: [['Trail Tent', 120, 380], ['Summit Backpack', 70, 190], ['Camp Stove', 40, 110], ['Hydro Bottle', 15, 40], ['Trek Poles', 30, 90], ['Solar Lantern', 20, 60]],
    9: [['SQL in Orbit', 18, 45], ['The Query Code', 15, 38], ['Data Tides', 14, 32], ['Indexing Stars', 20, 48], ['Join the Fleet', 16, 36], ['Null and Void', 12, 28]],
    10: [['Robo Kit', 45, 130], ['Puzzle Cube', 8, 22], ['Star Blocks', 25, 70], ['Drone Mini', 60, 150], ['Racing Track', 35, 95]],
    11: [['Neon Jacket', 80, 220], ['Urban Hoodie', 40, 95], ['Silk Scarf', 30, 85], ['Denim Classic', 45, 120], ['Wool Beanie', 12, 30]],
    12: [['Runner X', 70, 160], ['Trail Boot', 90, 210], ['Court Sneaker', 55, 130], ['Sandal Breeze', 20, 55]],
  };
  const products = [];
  for (const [cat, items] of Object.entries(catalog)) {
    for (const [name, lo, hi] of items) {
      const id = products.length + 1;
      products.push({ id, name, category_id: Number(cat), price: money(k.int(lo * 100, hi * 100) / 100), stock: k.chance(0.1) ? 0 : k.int(3, 240),
        discontinued: k.chance(0.1) ? 1 : 0, launched_on: k.day('2022-01-01', '2026-03-31') });
    }
  }
  products[0].stock = 40;
  const cities = [['Mumbai', 'India'], ['Pune', 'India'], ['Bengaluru', 'India'], ['Delhi', 'India'], ['London', 'UK'], ['Manchester', 'UK'], ['Berlin', 'Germany'], ['Munich', 'Germany'],
    ['Paris', 'France'], ['Lyon', 'France'], ['Toronto', 'Canada'], ['Austin', 'USA'], ['Seattle', 'USA'], ['Tokyo', 'Japan'], ['Sydney', 'Australia']];
  const domains = ['orbitmail.com', 'nebula.io', 'quasar.net', 'mail.co'];
  const customers = names(k, 120).map(([f, l], i) => {
    const [city, country] = k.weighted(cities.map(c => [c, c[1] === 'India' ? 2.2 : 1]));
    return { id: i + 1, name: `${f} ${l}`, email: k.chance(0.09) ? null : `${f}.${l}${k.chance(0.3) ? k.int(1, 99) : ''}@${k.pick(domains)}`.toLowerCase(),
      city, country, tier: k.weighted([['bronze', 5], ['silver', 3], ['gold', 2], ['platinum', 1]]), joined_on: k.day('2023-01-01', '2026-04-30') };
  });
  const buyers = customers.filter(c => c.id % 9 !== 4);
  const sellable = products.filter(p => ![12, 27, 41, 55].includes(p.id));
  const orders = [], order_items = [];
  for (let id = 1; id <= 460; id++) {
    const c = k.pick(buyers);
    const from = c.joined_on > '2025-01-01' ? c.joined_on : '2025-01-01';
    const ordered_at = k.day(from, '2026-06-30');
    const status = k.weighted([['delivered', 55], ['shipped', 15], ['processing', 10], ['cancelled', 12], ['returned', 8]]);
    const shipped_at = status === 'processing' || status === 'cancelled' ? null : addDays(ordered_at, k.int(1, 6));
    orders.push({ id, customer_id: c.id, ordered_at, status, shipped_at });
    const lines = k.weighted([[1, 4], [2, 4], [3, 2], [4, 1]]);
    for (const p of k.shuffle(sellable).slice(0, lines)) {
      const unit_price = k.chance(0.15) ? money(p.price * 0.9) : p.price;
      order_items.push({ id: order_items.length + 1, order_id: id, product_id: p.id, quantity: k.weighted([[1, 6], [2, 3], [3, 1], [4, 1], [5, 1]]), unit_price });
    }
  }
  const comments = ['Works great', 'Fast delivery', 'Not as described', 'Would buy again', 'Solid build', 'Too expensive', 'Exceeded expectations', 'Average'];
  const reviews = [];
  const seenReview = new Set();
  while (reviews.length < 260) {
    const item = k.pick(order_items);
    const order = orders[item.order_id - 1];
    const key = order.customer_id + ':' + item.product_id;
    if (seenReview.has(key) || order.status === 'cancelled') continue;
    seenReview.add(key);
    reviews.push({ id: reviews.length + 1, product_id: item.product_id, customer_id: order.customer_id, rating: k.weighted([[5, 9], [4, 7], [3, 3], [2, 2], [1, 2]]),
      created_at: addDays(order.ordered_at, k.int(3, 40)), comment: k.chance(0.35) ? null : k.pick(comments) });
  }
  return [
    `CREATE TABLE categories (\n  id INTEGER PRIMARY KEY,\n  name TEXT NOT NULL,\n  parent_id INTEGER REFERENCES categories(id)\n);`,
    `CREATE TABLE products (\n  id INTEGER PRIMARY KEY,\n  name TEXT NOT NULL,\n  category_id INTEGER NOT NULL REFERENCES categories(id),\n  price REAL NOT NULL,\n  stock INTEGER NOT NULL,\n  discontinued INTEGER NOT NULL DEFAULT 0,\n  launched_on TEXT\n);`,
    `CREATE TABLE customers (\n  id INTEGER PRIMARY KEY,\n  name TEXT NOT NULL,\n  email TEXT,\n  city TEXT NOT NULL,\n  country TEXT NOT NULL,\n  tier TEXT NOT NULL,\n  joined_on TEXT NOT NULL\n);`,
    `CREATE TABLE orders (\n  id INTEGER PRIMARY KEY,\n  customer_id INTEGER NOT NULL REFERENCES customers(id),\n  ordered_at TEXT NOT NULL,\n  status TEXT NOT NULL,\n  shipped_at TEXT\n);`,
    `CREATE TABLE order_items (\n  id INTEGER PRIMARY KEY,\n  order_id INTEGER NOT NULL REFERENCES orders(id),\n  product_id INTEGER NOT NULL REFERENCES products(id),\n  quantity INTEGER NOT NULL,\n  unit_price REAL NOT NULL\n);`,
    `CREATE TABLE reviews (\n  id INTEGER PRIMARY KEY,\n  product_id INTEGER NOT NULL REFERENCES products(id),\n  customer_id INTEGER NOT NULL REFERENCES customers(id),\n  rating INTEGER NOT NULL,\n  created_at TEXT NOT NULL,\n  comment TEXT\n);`,
    inserts('categories', ['id', 'name', 'parent_id'], categories, reverse),
    inserts('products', ['id', 'name', 'category_id', 'price', 'stock', 'discontinued', 'launched_on'], products, reverse),
    inserts('customers', ['id', 'name', 'email', 'city', 'country', 'tier', 'joined_on'], customers, reverse),
    inserts('orders', ['id', 'customer_id', 'ordered_at', 'status', 'shipped_at'], orders, reverse),
    inserts('order_items', ['id', 'order_id', 'product_id', 'quantity', 'unit_price'], order_items, reverse),
    inserts('reviews', ['id', 'product_id', 'customer_id', 'rating', 'created_at', 'comment'], reviews, reverse),
  ].join('\n\n');
}

function crew(reverse) {
  const k = kit(4411);
  const departments = [
    [1, 'Engineering', 'Pune', 4200000], [2, 'Research', 'Bengaluru', 2600000], [3, 'Operations', 'Mumbai', 1900000], [4, 'Finance', 'Mumbai', 1100000],
    [5, 'Marketing', 'Delhi', 1400000], [6, 'People', 'Pune', 700000], [7, 'Legal', 'Delhi', 650000], [8, 'Security', 'Pune', 500000],
  ].map(([id, name, location, budget]) => ({ id, name, location, budget }));
  const ladders = {
    1: [['Engineer I', 52000, 68000], ['Engineer II', 68000, 90000], ['Senior Engineer', 90000, 125000], ['Lead Engineer', 120000, 150000]],
    2: [['Research Associate', 55000, 72000], ['Scientist', 75000, 105000], ['Senior Scientist', 105000, 140000], ['Principal Scientist', 135000, 165000]],
    3: [['Coordinator', 38000, 52000], ['Specialist', 50000, 70000], ['Ops Manager', 72000, 98000], ['Lead Planner', 90000, 115000]],
    4: [['Analyst', 48000, 66000], ['Accountant', 58000, 80000], ['Controller', 90000, 120000], ['Finance Lead', 110000, 135000]],
    5: [['Marketer', 42000, 60000], ['Brand Specialist', 55000, 78000], ['Growth Manager', 78000, 102000], ['Creative Lead', 95000, 120000]],
    6: [['People Partner', 45000, 65000], ['Recruiter', 42000, 62000], ['People Lead', 85000, 110000]],
    7: [['Paralegal', 46000, 62000], ['Counsel', 95000, 135000], ['Senior Counsel', 125000, 155000]],
  };
  const heads = { 1: 'VP Engineering', 2: 'VP Research', 3: 'VP Operations', 4: 'VP Finance', 5: 'VP Marketing', 6: 'VP People', 7: 'General Counsel' };
  const people = names(k, 92);
  const employees = [];
  const add = (dept, manager, title, lo, hi, hireFrom) => {
    const [f, l] = people[employees.length];
    const id = employees.length + 1;
    const hired_on = k.day(hireFrom, '2026-05-31');
    employees.push({ id, first_name: f, last_name: l, email: `${f}.${l}@helix.corp`.toLowerCase(), department_id: dept, manager_id: manager, title,
      salary: Math.round(k.int(lo, hi) / 500) * 500, hired_on, terminated_on: null });
    return id;
  };
  add(null, null, 'Chief Executive', 240000, 260000, '2014-01-01');
  const headIds = {};
  for (let d = 1; d <= 7; d++) headIds[d] = add(d, 1, heads[d], 150000, 190000, '2015-01-01');
  const weights = [[1, 26], [2, 14], [3, 12], [4, 8], [5, 8], [6, 4], [7, 3]];
  const leads = {};
  while (employees.length < 92) {
    const d = k.weighted(weights);
    const ladder = ladders[d];
    const level = k.weighted(ladder.map((_, i) => [i, i === ladder.length - 1 ? 1 : 4 - i]));
    const [title, lo, hi] = ladder[level];
    const isLead = level === ladder.length - 1;
    const manager = isLead || !leads[d] || k.chance(0.35) ? headIds[d] : k.pick(leads[d]);
    const id = add(d, manager, title, lo, hi, '2016-01-01');
    if (isLead) (leads[d] = leads[d] || []).push(id);
  }
  for (const e of employees) {
    if (e.id > 8 && k.chance(0.09)) e.terminated_on = addDays(e.hired_on, k.int(200, 1400)) > '2026-06-30' ? '2026-06-15' : addDays(e.hired_on, k.int(200, 1400));
  }
  const projects = [
    ['Atlas Engine', 1, 'active'], ['Quantum Cache', 1, 'done'], ['Helix Mobile', 1, 'active'], ['Deep Scan', 2, 'active'], ['Protein Fold', 2, 'paused'],
    ['Lab Automation', 2, 'done'], ['Route Optimizer', 3, 'active'], ['Warehouse Grid', 3, 'done'], ['Budget Pulse', 4, 'active'], ['Audit Trail', 4, 'done'],
    ['Brand Nova', 5, 'active'], ['Launch Wave', 5, 'paused'], ['Talent Radar', 6, 'active'], ['Onboard Flow', 6, 'done'],
  ].map(([name, department_id, status], i) => {
    const start_on = k.day('2023-01-01', '2025-12-31');
    return { id: i + 1, name, department_id, status, start_on, end_on: status === 'done' ? addDays(start_on, k.int(90, 400)) : null, budget: k.int(8, 90) * 10000 };
  });
  const assignments = [];
  const taken = new Set();
  const assign = (employee_id, project_id, role) => {
    const key = employee_id + ':' + project_id;
    if (taken.has(key)) return;
    taken.add(key);
    assignments.push({ employee_id, project_id, role, hours: role === 'owner' ? k.int(120, 420) : k.int(8, 260) });
  };
  for (const p of projects) {
    const staff = employees.filter(e => e.department_id === p.department_id && e.id > 8);
    assign((staff.find(e => leads[p.department_id] && leads[p.department_id].includes(e.id)) || staff[0] || employees[headIds[p.department_id] - 1]).id, p.id, 'owner');
  }
  for (const e of employees.slice(8)) {
    if (k.chance(0.22)) continue;
    const own = projects.filter(p => p.department_id === e.department_id);
    const pool = own.length && k.chance(0.8) ? own : projects;
    for (let i = k.int(1, 2); i > 0; i--) assign(e.id, k.pick(pool).id, k.weighted([['contributor', 6], ['reviewer', 2]]));
  }
  return [
    `CREATE TABLE departments (\n  id INTEGER PRIMARY KEY,\n  name TEXT NOT NULL,\n  location TEXT NOT NULL,\n  budget INTEGER NOT NULL\n);`,
    `CREATE TABLE employees (\n  id INTEGER PRIMARY KEY,\n  first_name TEXT NOT NULL,\n  last_name TEXT NOT NULL,\n  email TEXT NOT NULL,\n  department_id INTEGER REFERENCES departments(id),\n  manager_id INTEGER REFERENCES employees(id),\n  title TEXT NOT NULL,\n  salary INTEGER NOT NULL,\n  hired_on TEXT NOT NULL,\n  terminated_on TEXT\n);`,
    `CREATE TABLE projects (\n  id INTEGER PRIMARY KEY,\n  name TEXT NOT NULL,\n  department_id INTEGER NOT NULL REFERENCES departments(id),\n  status TEXT NOT NULL,\n  start_on TEXT NOT NULL,\n  end_on TEXT,\n  budget INTEGER NOT NULL\n);`,
    `CREATE TABLE assignments (\n  employee_id INTEGER NOT NULL REFERENCES employees(id),\n  project_id INTEGER NOT NULL REFERENCES projects(id),\n  role TEXT NOT NULL,\n  hours INTEGER NOT NULL,\n  PRIMARY KEY (employee_id, project_id)\n);`,
    inserts('departments', ['id', 'name', 'location', 'budget'], departments, reverse),
    inserts('employees', ['id', 'first_name', 'last_name', 'email', 'department_id', 'manager_id', 'title', 'salary', 'hired_on', 'terminated_on'], employees, reverse),
    inserts('projects', ['id', 'name', 'department_id', 'status', 'start_on', 'end_on', 'budget'], projects, reverse),
    inserts('assignments', ['employee_id', 'project_id', 'role', 'hours'], assignments, reverse),
  ].join('\n\n');
}

function starport(reverse) {
  const k = kit(7719);
  const planets = [
    ['Aurelia', 'Core', 8200, 1.0, 0], ['Brontes', 'Core', 5400, 1.3, 1], ['Cygna', 'Core', 3100, 0.9, 0], ['Dravos', 'Rim', 940, 1.7, 1], ['Elara', 'Rim', 620, 0.8, 0],
    ['Fenris', 'Rim', 310, 2.1, 0], ['Gaia Nova', 'Frontier', 120, 1.1, 1], ['Hydrus', 'Frontier', 75, 0.6, 0], ['Ixion', 'Frontier', 18, 0.4, 1], ['Juno Deep', 'Deep', 4, 1.9, 0],
    ['Kepler Rest', 'Deep', 1.5, 0.3, 1], ['Lumen', 'Core', 2700, 1.05, 0],
  ].map(([name, sector, population_m, gravity, has_ring], i) => ({ id: i + 1, name, sector, population_m, gravity, has_ring }));
  const signs = ['Viper', 'Nova', 'Ghost', 'Comet', 'Blaze', 'Echo', 'Raven', 'Frost', 'Orbit', 'Talon', 'Ember', 'Drift', 'Halo', 'Pulse', 'Zephyr', 'Onyx', 'Quill', 'Rogue', 'Saber', 'Tempest',
    'Umbra', 'Vector', 'Warden', 'Xeno', 'Yarrow', 'Zenith', 'Atlas', 'Bolt', 'Cipher', 'Dagger', 'Eclipse', 'Flint', 'Gale', 'Hex', 'Ion', 'Jinx', 'Kestrel', 'Lynx', 'Mirage', 'Nomad'];
  const ranks = [['Ensign', 52000, 64000], ['Lieutenant', 64000, 82000], ['Commander', 82000, 108000], ['Captain', 108000, 140000]];
  const pilots = names(k, 40).map(([f, l], i) => {
    const level = i < 4 ? 3 : i < 12 ? 2 : k.weighted([[0, 4], [1, 3]]);
    const [rank, lo, hi] = ranks[level];
    return { id: i + 1, name: `${f} ${l}`, callsign: signs[i], rank, home_planet_id: k.int(1, 12), mentor_id: null, hired_on: k.day('2012-01-01', '2026-02-28'),
      salary: Math.round(k.int(lo, hi) / 100) * 100, level };
  });
  for (const p of pilots) {
    if (p.level < 3 && k.chance(0.75)) {
      const seniors = pilots.filter(q => q.level > p.level);
      p.mentor_id = k.pick(seniors).id;
    }
  }
  const classes = [['Courier', 20, 80], ['Freighter', 400, 1200], ['Cruiser', 150, 400], ['Scout', 5, 30], ['Hauler', 900, 2500]];
  const shipNames = ['Starling', 'Iron Tide', 'Solace', 'Wayfarer', 'Kingfisher', 'Obsidian', 'Polaris', 'Driftwood', 'Meridian', 'Harbinger', 'Lantern', 'Vagrant', 'Cobalt', 'Seraph', 'Juniper',
    'Monarch', 'Northwind', 'Pilgrim', 'Quasar', 'Rook', 'Sundance', 'Thistle', 'Valiant', 'Wanderer', 'Yonder', 'Zephyrine', 'Anvil', 'Borealis', 'Corsair', 'Daybreak'];
  const freePilots = k.shuffle(pilots.map(p => p.id));
  const ships = shipNames.map((name, i) => {
    const [cls, lo, hi] = k.pick(classes);
    return { id: i + 1, name, class: cls, capacity_t: k.int(lo, hi), built_year: k.int(2088, 2125), pilot_id: k.chance(0.15) ? null : freePilots.pop() };
  });
  const flights = [];
  for (let id = 1; id <= 320; id++) {
    const ship = k.pick(ships);
    const origin = k.int(1, 12);
    let dest = k.int(1, 11);
    if (dest >= origin) dest++;
    const departed_on = k.day('2125-01-01', '2126-06-30');
    const status = k.weighted([['arrived', 70], ['delayed', 12], ['in_transit', 12], ['lost', 6]]);
    const distance_ly = money(k.int(30, 4800) / 10);
    const arrived_on = status === 'arrived' || status === 'delayed' ? addDays(departed_on, Math.max(1, Math.round(distance_ly / 40)) + (status === 'delayed' ? k.int(3, 12) : 0)) : null;
    flights.push({ id, ship_id: ship.id, origin_id: origin, dest_id: dest, departed_on, arrived_on, distance_ly, status });
  }
  const items = { Food: ['Grain', 'Hydro Greens', 'Protein Packs', 'Spice Crates'], Medical: ['Med Kits', 'Vaccines', 'Bio Gel'], Ore: ['Iridium', 'Titanium', 'Helium-3', 'Cobalt Ore'],
    Tech: ['Nav Cores', 'Quantum Chips', 'Drone Parts'], Fuel: ['Plasma Cells', 'Deuterium'], Luxury: ['Synth Silk', 'Star Wine', 'Ancient Relics'] };
  const cargo = [];
  for (const f of flights) {
    for (let n = k.weighted([[0, 1], [1, 3], [2, 4], [3, 3], [4, 1]]); n > 0; n--) {
      const category = k.weighted([['Food', 4], ['Medical', 2], ['Ore', 4], ['Tech', 3], ['Fuel', 2], ['Luxury', 1]]);
      const mass_t = money(k.int(5, 3000) / 10);
      const rate = { Food: 40, Medical: 300, Ore: 120, Tech: 900, Fuel: 80, Luxury: 2500 }[category];
      cargo.push({ id: cargo.length + 1, flight_id: f.id, item: k.pick(items[category]), category, mass_t, value_cr: Math.round(mass_t * rate * (0.7 + k.r() * 0.6)) });
    }
  }
  return [
    `CREATE TABLE planets (\n  id INTEGER PRIMARY KEY,\n  name TEXT NOT NULL,\n  sector TEXT NOT NULL,\n  population_m REAL NOT NULL,\n  gravity REAL NOT NULL,\n  has_ring INTEGER NOT NULL\n);`,
    `CREATE TABLE pilots (\n  id INTEGER PRIMARY KEY,\n  name TEXT NOT NULL,\n  callsign TEXT NOT NULL UNIQUE,\n  rank TEXT NOT NULL,\n  home_planet_id INTEGER NOT NULL REFERENCES planets(id),\n  mentor_id INTEGER REFERENCES pilots(id),\n  hired_on TEXT NOT NULL,\n  salary INTEGER NOT NULL\n);`,
    `CREATE TABLE ships (\n  id INTEGER PRIMARY KEY,\n  name TEXT NOT NULL,\n  class TEXT NOT NULL,\n  capacity_t INTEGER NOT NULL,\n  built_year INTEGER NOT NULL,\n  pilot_id INTEGER REFERENCES pilots(id)\n);`,
    `CREATE TABLE flights (\n  id INTEGER PRIMARY KEY,\n  ship_id INTEGER NOT NULL REFERENCES ships(id),\n  origin_id INTEGER NOT NULL REFERENCES planets(id),\n  dest_id INTEGER NOT NULL REFERENCES planets(id),\n  departed_on TEXT NOT NULL,\n  arrived_on TEXT,\n  distance_ly REAL NOT NULL,\n  status TEXT NOT NULL\n);`,
    `CREATE TABLE cargo (\n  id INTEGER PRIMARY KEY,\n  flight_id INTEGER NOT NULL REFERENCES flights(id),\n  item TEXT NOT NULL,\n  category TEXT NOT NULL,\n  mass_t REAL NOT NULL,\n  value_cr INTEGER NOT NULL\n);`,
    inserts('planets', ['id', 'name', 'sector', 'population_m', 'gravity', 'has_ring'], planets, reverse),
    inserts('pilots', ['id', 'name', 'callsign', 'rank', 'home_planet_id', 'mentor_id', 'hired_on', 'salary'], pilots, reverse),
    inserts('ships', ['id', 'name', 'class', 'capacity_t', 'built_year', 'pilot_id'], ships, reverse),
    inserts('flights', ['id', 'ship_id', 'origin_id', 'dest_id', 'departed_on', 'arrived_on', 'distance_ly', 'status'], flights, reverse),
    inserts('cargo', ['id', 'flight_id', 'item', 'category', 'mass_t', 'value_cr'], cargo, reverse),
  ].join('\n\n');
}

export const DATASETS = [
  { id: 'market', name: 'NEON MARKET', blurb: 'Online store: customers, products, categories, orders, order lines and reviews.', build: market },
  { id: 'crew', name: 'HELIX CORP', blurb: 'Company staff: departments, employees with managers, projects and assignments.', build: crew },
  { id: 'starport', name: 'ORBITAL STARPORT', blurb: 'Space logistics: planets, pilots with mentors, ships, flights and cargo.', build: starport },
  { id: 'scratch', name: 'SCRATCH', blurb: 'An empty database for your own tables.', build: () => '' },
];

export const datasetById = id => DATASETS.find(d => d.id === id);
export function buildScript(id, opts = {}) {
  const d = datasetById(id);
  return d ? d.build(!!opts.reverse) : '';
}
