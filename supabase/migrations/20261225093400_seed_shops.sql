-- ============================================================
-- VIT Canteen - Migration 5: Seed the 6 Actual Campus Shops
-- Target Project: VIT_canteen (ketajzxnmdifhavjcblw, ap-south-1)
-- ============================================================

-- Idempotent seed based on the 6 actual shops in index.html & images/.
-- No fake users, vendors, or orders are inserted.

insert into public.shops (slug, name, description, image_url, contact_phone, is_open, display_order)
values
    (
        'chatkor-chat-bhandar',
        'Chatkor Chat Bhandar',
        'Punyachi chav - fresh, hygienic and spicy authentic chaat, bhel, and puri specials (₹22 & ₹44 Specials).',
        'images/Chatkor Chat Bhandar.jpeg',
        '8180897272',
        true,
        1
    ),
    (
        'fruit-and-fruity-snacks-hub',
        'Fruit & Fruity Snacks Hub',
        'Fresh fruit juices, thick magic shakes, mocktails, Maggi, fries, parathas, and grilled sandwiches.',
        'images/Fruit & Fruity Snacks Hub.jpeg',
        '8830441347',
        true,
        2
    ),
    (
        'fruit-and-milkshakes',
        'Fruit & Milkshakes',
        'Freshly blended thick fruit milkshakes, seasonal juices, cooling sarbats, and fruit plates.',
        'images/Fruit & Milkshakes.jpeg',
        null,
        true,
        3
    ),
    (
        'mahajan-mess-and-snacks-centre',
        'Mahajan Mess & Snacks Centre',
        'Homestyle Maharashtrian breakfast, pav bhaji, parathas, rice dishes, lunch plates, and healthy matki bhel.',
        'images/Mahajan Mess & snacks Centre.jpeg',
        '9226662273 / 9272533057',
        true,
        4
    ),
    (
        'parth-restaurant-and-dining-hall',
        'Parth Restaurant & Dining Hall',
        'Full-service campus dining with South Indian, Chinese, momos, Punjabi main course, Indian breads, rice, and thalis.',
        'images/Parth Restaurant & dinning Hall.jpeg',
        null,
        true,
        5
    ),
    (
        'value-xpress',
        'Value Xpress',
        'A product of Kannu Ki Chai - signature desi chai, filter coffee, coolers, bun maska, toasties, rolls, Maggi, sandwiches & value combos. (5% GST Additional)',
        'images/Value Xpress.jpeg',
        null,
        true,
        6
    )
on conflict (slug) do update set
    name = excluded.name,
    description = excluded.description,
    image_url = excluded.image_url,
    contact_phone = excluded.contact_phone,
    display_order = excluded.display_order;
