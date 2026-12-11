import { expect, test } from "@playwright/test";

const BASE_URL = "http://127.0.0.1:" + (process.env.VEYRO_TEST_WEB_PORT ?? "3100");

test.describe("Google Maps Auto-Nearest Service Locator", () => {
  test("API routes respond cleanly in fallback mode and resolve Egypt areas", async ({
    request,
  }) => {
    const nearbyRes = await request.get(
      `${BASE_URL}/api/maps/nearby-providers?lat=30.0561&lng=31.3301&lang=ar`,
    );
    expect(nearbyRes.status()).toBe(200);
    const nearbyJson = (await nearbyRes.json()) as {
      ok: boolean;
      configured: boolean;
      source: string;
      userLocation: { lat: number; lng: number };
    };
    expect(nearbyJson.ok).toBe(true);
    expect(nearbyJson.userLocation.lat).toBeCloseTo(30.0561, 3);
    expect(nearbyJson.userLocation.lng).toBeCloseTo(31.3301, 3);

    const geoRes = await request.get(
      `${BASE_URL}/api/maps/geocode?address=Maadi&lang=ar`,
    );
    expect(geoRes.status()).toBe(200);
    const geoJson = (await geoRes.json()) as {
      ok: boolean;
      location: { lat: number; lng: number; labelAr: string } | null;
    };
    expect(geoJson.ok).toBe(true);
    expect(geoJson.location).not.toBeNull();
    expect(geoJson.location?.lat).toBeCloseTo(29.9602, 2);

    const ipRes = await request.get(`${BASE_URL}/api/maps/ip-locate?lang=ar`);
    expect(ipRes.status()).toBe(200);
    const ipJson = (await ipRes.json()) as {
      ok: boolean;
      location: { lat: number; lng: number; labelAr: string; labelEn: string };
    };
    expect(ipJson.ok).toBe(true);
    expect(ipJson.location.labelAr.length).toBeGreaterThan(2);

    const geolocateRes = await request.post(`${BASE_URL}/api/maps/geolocate`);
    expect(geolocateRes.status()).toBe(200);

    const autoRes = await request.get(
      `${BASE_URL}/api/maps/autocomplete?input=${encodeURIComponent("مدينة نصر")}&lang=ar`,
    );
    expect(autoRes.status()).toBe(200);
    const autoJson = (await autoRes.json()) as {
      ok: boolean;
      suggestions: Array<{ title: string }>;
    };
    expect(autoJson.ok).toBe(true);
  });

  test("uses real live browser GPS when granted and never inserts wrong IP data silently when denied", async ({
    browser,
  }) => {
    // 1. Denied/Unavailable GPS -> MUST NOT silently overwrite address with inaccurate ISP city
    const deniedContext = await browser.newContext({
      viewport: { width: 1280, height: 800 },
      permissions: [],
    });
    const deniedPage = await deniedContext.newPage();
    await deniedPage.goto(`${BASE_URL}/ar/auth?mode=signin`, {
      waitUntil: "networkidle",
    });
    await deniedPage
      .getByRole("button", { name: /كريم منصور|Karim Mansour/i })
      .first()
      .click();
    await deniedPage.waitForURL("**/ar/driver**");

    await deniedPage.goto(`${BASE_URL}/ar/driver/workshops`, {
      waitUntil: "networkidle",
    });
    await deniedPage
      .getByRole("button", { name: "تحديد موقعي التلقائي" })
      .first()
      .click();

    await expect(
      deniedPage.getByRole("button", { name: "تجربة الموقع التقريبي عبر الشبكة" }),
    ).toBeVisible();
    await expect(
      deniedPage.getByText("القاهرة · وسط البلد"),
    ).toBeVisible();
    await deniedContext.close();

    // 2. Real Live GPS granted -> accurately resolves Zamalek address & sorts nearest
    const gpsContext = await browser.newContext({
      viewport: { width: 1280, height: 800 },
      permissions: ["geolocation"],
      geolocation: { latitude: 30.0609, longitude: 31.2197, accuracy: 25 },
    });
    const gpsPage = await gpsContext.newPage();
    await gpsPage.route("**/api/maps/geocode?lat=30.0609**", async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          ok: true,
          configured: true,
          source: "google_geocoding",
          location: {
            lat: 30.0609,
            lng: 31.2197,
            labelEn: "26th of July Corridor, Zamalek, Cairo",
            labelAr: "محور ٢٦ يوليو، الزمالك، القاهرة",
          },
        }),
      });
    });

    await gpsPage.goto(`${BASE_URL}/ar/auth?mode=signin`, {
      waitUntil: "networkidle",
    });
    await gpsPage
      .getByRole("button", { name: /كريم منصور|Karim Mansour/i })
      .first()
      .click();
    await gpsPage.waitForURL("**/ar/driver**");

    await gpsPage.goto(`${BASE_URL}/ar/driver/workshops`, {
      waitUntil: "networkidle",
    });
    await gpsPage
      .getByRole("button", { name: "تحديد موقعي التلقائي" })
      .first()
      .click();

    await expect(
      gpsPage.getByPlaceholder(/اكتب اسم شارعك أو منطقتك بدقة/i),
    ).toHaveValue("محور ٢٦ يوليو، الزمالك، القاهرة");
    await expect(
      gpsPage.getByText(/محور ٢٦ يوليو، الزمالك، القاهرة/).first(),
    ).toBeVisible();

    // 3. Booking Wizard live GPS populates exact street address without error
    await gpsPage.goto(`${BASE_URL}/ar/driver/bookings/new`, {
      waitUntil: "networkidle",
    });
    await gpsPage.getByRole("button", { name: "متابعة" }).click();
    await gpsPage.getByRole("button", { name: "متابعة" }).click();
    await gpsPage.getByRole("button", { name: "متابعة" }).click();
    await gpsPage.getByRole("button", { name: "تحديد موقعي بالـ GPS" }).click();
    await expect(gpsPage.getByPlaceholder("اكتب العنوان بالتفصيل")).toHaveValue(
      "محور ٢٦ يوليو، الزمالك، القاهرة",
    );
    await gpsContext.close();
  });

  test("recomputes nearest mechanic dynamically and pulls live Google Maps Places data when available", async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    page.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(msg.text());
    });

    // Sign in as Demo Driver first
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`${BASE_URL}/ar/auth?mode=signin`, {
      waitUntil: "networkidle",
    });
    await page
      .getByRole("button", { name: /كريم منصور|Karim Mansour/i })
      .first()
      .click();
    await page.waitForURL("**/ar/driver**");

    await page.goto(`${BASE_URL}/ar/driver/workshops`, {
      waitUntil: "networkidle",
    });

    // Click Nasr City preset -> Ahmed Said (Nasr City) should automatically be nearest
    await page.getByRole("button", { name: "مدينة نصر", exact: true }).click();
    await expect(
      page.locator("section").filter({ hasText: "أقرب مقدم خدمة لموقعك الآن" }),
    ).toContainText("أحمد سعيد");

    // Click Maadi preset -> Omar Mostafa (Maadi) should automatically become nearest
    await page.getByRole("button", { name: "المعادي", exact: true }).click();
    await expect(
      page.locator("section").filter({ hasText: "أقرب مقدم خدمة لموقعك الآن" }),
    ).toContainText("عمر مصطفى");

    // Mock Google Maps Places API returning a closer center right in Maadi
    await page.route("**/api/maps/nearby-providers**", async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          ok: true,
          configured: true,
          source: "google_places",
          userLocation: { lat: 29.9602, lng: 31.2569 },
          fetchedAt: new Date().toISOString(),
          nearestProvider: null,
          providers: [
            {
              id: "gmaps_place_maadi_1",
              placeId: "ChIJVeyroMaadiTest1",
              name: "Maadi Pro OBD & German Motors",
              address: "9 Road 9, Maadi, Cairo",
              lat: 29.9602,
              lng: 31.2569,
              rating: 4.9,
              reviewsCount: 418,
              phone: "+20 10 9988 7766",
              website: "https://example.com",
              openNow: true,
              businessStatus: "OPERATIONAL",
              types: ["car_repair"],
              distanceKm: 0.1,
              estimatedMinutes: 4,
              googleMapsUrl:
                "https://www.google.com/maps/search/?api=1&query=29.9605,31.2571",
              source: "google_places",
            },
          ],
        }),
      });
    });

    // Trigger area search for Maadi -> refreshes Google Places fetch
    const areaInput = page.getByPlaceholder(/اكتب اسم شارعك أو منطقتك بدقة/i);
    await areaInput.fill("المعادي");
    await page.getByRole("button", { name: "تحديد", exact: true }).click();

    const nearestBanner = page
      .locator("section")
      .filter({ hasText: "أقرب مقدم خدمة لموقعك الآن" });
    await expect(nearestBanner).toContainText("Maadi Pro OBD & German Motors");
    await expect(nearestBanner).toContainText("9 Road 9, Maadi, Cairo");
    await expect(nearestBanner).toContainText("+20 10 9988 7766");
    await expect(nearestBanner).toContainText("Google Maps API");

    // Open interactive Map tab and verify pin + Google Maps card work
    await page.getByRole("button", { name: "الخريطة", exact: true }).click();
    await expect(
      page.getByText("بيانات حية من Google Maps API"),
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: /Maadi Pro OBD/i }),
    ).toBeVisible();

    // Verify mobile layout has zero horizontal overflow
    await page.setViewportSize({ width: 375, height: 812 });
    const overflow = await page.evaluate(
      () =>
        document.documentElement.scrollWidth >
        document.documentElement.clientWidth,
    );
    expect(overflow).toBe(false);
    expect(consoleErrors).toHaveLength(0);
  });
});
