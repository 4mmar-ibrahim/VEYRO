import type {
  ChatThreadRecord,
  ConsumerBookingRecord,
  ConsumerServicePackage,
  MechanicProfileRecord,
  SavedAddressRecord,
  SavedPaymentCardRecord,
  UserNotificationRecord,
} from "@/types/veyro";

export function getInitialMechanics(): MechanicProfileRecord[] {
  return [
    {
      id: "mech_ahmed_said",
      name: { en: "Ahmed Said", ar: "أحمد سعيد" },
      title: { en: "Professional mechanic", ar: "ميكانيكي محترف" },
      rating: 4.5,
      reviewsLabel: { en: "2k reviews", ar: "٢ ألف تقييم" },
      distanceKm: 3.5,
      certified: true,
      available: true,
      about: {
        en: "Certified mobile & bay specialist in engine diagnostics, OBD-II fault tracing, and routine mechanical maintenance across Cairo.",
        ar: "فني معتمد ومتخصص في تشخيص أعطال المحرك وفحص OBD-II والصيانة الدورية في القاهرة.",
      },
      specialties: {
        en: "Engine diagnostics, Brakes, Suspension & Electrical",
        ar: "تشخيص المحرك، الفرامل، العفشة والكهرباء",
      },
      governorate: { en: "Cairo · Nasr City", ar: "القاهرة · مدينة نصر" },
      coordinates: { lat: 30.0561, lng: 31.3301 },
      startingPriceEgp: 550,
      providerProfileId: "prv_prof_delta",
      ownerUserId: "usr_prv_delta",
    },
    {
      id: "mech_mohamed_salam",
      name: { en: "Mohamed Salam", ar: "محمد سلام" },
      title: { en: "Professional mechanic", ar: "ميكانيكي محترف" },
      rating: 4.5,
      reviewsLabel: { en: "1.5k reviews", ar: "١.٥ ألف تقييم" },
      distanceKm: 2.8,
      certified: true,
      available: true,
      about: {
        en: "10+ years servicing Japanese & Korean vehicles. Fast response for roadside battery, starter, and AC repairs.",
        ar: "خبرة أكثر من ١٠ سنوات في صيانة السيارات اليابانية والكورية وسرعة الاستجابة لأعطال التكييف والبطارية.",
      },
      specialties: {
        en: "AC systems, Oil change, Battery & Engine repair",
        ar: "أنظمة التكييف، تغيير الزيت، البطارية وإصلاح المحرك",
      },
      governorate: { en: "Giza · Dokki", ar: "الجيزة · الدقي" },
      coordinates: { lat: 30.0385, lng: 31.2121 },
      startingPriceEgp: 500,
      providerProfileId: "prv_prof_delta",
      ownerUserId: "usr_prv_delta",
    },
    {
      id: "mech_omar_mostafa",
      name: { en: "Omar Mostafa", ar: "عمر مصطفى" },
      title: { en: "Professional mechanic", ar: "ميكانيكي محترف" },
      rating: 4.5,
      reviewsLabel: { en: "980 reviews", ar: "٩٨٠ تقييم" },
      distanceKm: 4.1,
      certified: true,
      available: true,
      about: {
        en: "Contact this mechanic to confirm availability and discuss the work your vehicle needs.",
        ar: "تواصل مع هذا الميكانيكي لتأكيد الموعد ومناقشة الأعطال التي تحتاجها سيارتك.",
      },
      specialties: {
        en: "Brakes & electrical",
        ar: "الفرامل والكهرباء",
      },
      governorate: { en: "Cairo · Maadi", ar: "القاهرة · المعادي" },
      coordinates: { lat: 29.9602, lng: 31.2569 },
      startingPriceEgp: 550,
      providerProfileId: "prv_prof_maadi",
      ownerUserId: "usr_prv_west",
    },
    {
      id: "mech_yousef_zaki",
      name: { en: "Yousef Zaki", ar: "يوسف زكي" },
      title: { en: "Professional mechanic", ar: "ميكانيكي محترف" },
      rating: 4.5,
      reviewsLabel: { en: "640 reviews", ar: "٦٤٠ تقييم" },
      distanceKm: 5.2,
      certified: true,
      available: true,
      about: {
        en: "Contact this mechanic to confirm availability and discuss the work your vehicle needs.",
        ar: "تواصل مع هذا الميكانيكي لتأكيد الموعد ومناقشة الأعطال التي تحتاجها سيارتك.",
      },
      specialties: {
        en: "Brakes & suspension",
        ar: "الفرامل ونظام التعليق",
      },
      governorate: { en: "Giza · 6th of October", ar: "الجيزة · ٦ أكتوبر" },
      coordinates: { lat: 29.9737, lng: 30.9412 },
      startingPriceEgp: 600,
      providerProfileId: "prv_prof_west",
      ownerUserId: "usr_prv_west",
    },
  ];
}

export function getInitialServicePackages(): ConsumerServicePackage[] {
  return [
    {
      id: "pkg_engine",
      title: { en: "Engine Repair", ar: "إصلاح المحرك" },
      subtitle: {
        en: "OBD scan, misfire & ignition check",
        ar: "فحص كمبيوتر، تقطيع المحرك والإشعال",
      },
      fromPriceEgp: 600,
      estimatedMinutes: 60,
      imageUrl: "/images/vehicles/service-car.png",
      categoryId: "cat_diagnostics",
    },
    {
      id: "pkg_brakes",
      title: { en: "Brake Service", ar: "صيانة الفرامل" },
      subtitle: {
        en: "Brake pads, rotors & fluid bleed",
        ar: "تيل الفرامل، الطنابير وزيت الباكم",
      },
      fromPriceEgp: 550,
      estimatedMinutes: 45,
      imageUrl: "/images/vehicles/service-car.png",
      categoryId: "cat_brakes",
    },
    {
      id: "pkg_ac",
      title: { en: "AC systems", ar: "أنظمة التكييف" },
      subtitle: {
        en: "Freon recharge, compressor & leak test",
        ar: "شحن فريون، الكمبريسور واختبار التسريب",
      },
      fromPriceEgp: 700,
      estimatedMinutes: 50,
      imageUrl: "/images/vehicles/service-car.png",
      categoryId: "cat_ac",
    },
    {
      id: "pkg_oil",
      title: { en: "Oil change", ar: "تغيير الزيت" },
      subtitle: {
        en: "Synthetic oil, OEM filter & fluid top-up",
        ar: "زيت تخليقي، فلتر أصلي ومراجعة السوائل",
      },
      fromPriceEgp: 500,
      estimatedMinutes: 30,
      imageUrl: "/images/vehicles/service-car.png",
      categoryId: "cat_periodic",
    },
  ];
}

export function getInitialConsumerBookings(): ConsumerBookingRecord[] {
  const seedTime = "2026-12-06T09:00:00.000Z";
  return [
    {
      id: "cbkg_1024",
      bookingNumber: "#VYR1024",
      driverUserId: "usr_drv_karim",
      vehicleId: "veh_drv1_elantra",
      vehicleLabel: "Hyundai Elantra CN7 2021",
      plateNumber: "س ج د 4821",
      serviceId: "pkg_brakes",
      serviceTitle: { en: "Brake Service", ar: "صيانة الفرامل" },
      mechanicId: "mech_ahmed_said",
      mechanicName: { en: "Ahmed Said", ar: "أحمد سعيد" },
      providerOwnerUserId: "usr_prv_delta",
      scheduledDateIso: "2026-12-07",
      scheduledTimeSlot: "11:00 AM",
      locationType: "my_location",
      addressText: "14 Abbas El-Akkad St, Nasr City, Cairo",
      locationNotes: "Parked near Gate B",
      paymentMethod: "cash",
      basePriceEgp: 550,
      serviceFeeEgp: 50,
      totalEgp: 600,
      status: "on_the_way",
      etaMinutes: 12,
      createdAt: seedTime,
      updatedAt: seedTime,
    },
    {
      id: "cbkg_1019",
      bookingNumber: "#VYR1019",
      driverUserId: "usr_drv_karim",
      vehicleId: "veh_drv1_sunny",
      vehicleLabel: "Nissan Sunny N17 2019",
      plateNumber: "ن ص و 9104",
      serviceId: "pkg_oil",
      serviceTitle: { en: "Oil change", ar: "تغيير الزيت" },
      mechanicId: "mech_mohamed_salam",
      mechanicName: { en: "Mohamed Salam", ar: "محمد سلام" },
      providerOwnerUserId: "usr_prv_delta",
      scheduledDateIso: "2026-11-28",
      scheduledTimeSlot: "02:00 PM",
      locationType: "workshop",
      addressText: "Delta Precision Workshop, Nasr City",
      paymentMethod: "card",
      cardLast4: "4242",
      basePriceEgp: 500,
      serviceFeeEgp: 50,
      totalEgp: 550,
      status: "completed",
      createdAt: "2026-11-28T10:00:00.000Z",
      updatedAt: "2026-11-28T13:30:00.000Z",
    },
    {
      id: "cbkg_2005",
      bookingNumber: "#VYR2005",
      driverUserId: "usr_drv_salma",
      vehicleId: "veh_drv2_corolla",
      vehicleLabel: "Toyota Corolla E210 2020",
      plateNumber: "FDS-2349",
      serviceId: "pkg_engine",
      serviceTitle: { en: "Engine Repair", ar: "إصلاح المحرك" },
      mechanicId: "mech_omar_mostafa",
      mechanicName: { en: "Omar Mostafa", ar: "عمر مصطفى" },
      providerOwnerUserId: "usr_prv_west",
      scheduledDateIso: "2026-12-08",
      scheduledTimeSlot: "10:00 AM",
      locationType: "my_location",
      addressText: "22 Mohi El-Din Abou El-Ezz, Dokki, Giza",
      paymentMethod: "cash",
      basePriceEgp: 600,
      serviceFeeEgp: 50,
      totalEgp: 650,
      status: "confirmed",
      createdAt: seedTime,
      updatedAt: seedTime,
    },
  ];
}

export function getInitialSavedAddresses(): SavedAddressRecord[] {
  const seedTime = "2026-12-01T08:00:00.000Z";
  return [
    {
      id: "addr_karim_home",
      ownerUserId: "usr_drv_karim",
      label: "Home",
      addressLine: "14 Abbas El-Akkad St, Nasr City",
      city: "Cairo",
      notes: "Ground garage entrance",
      isDefault: true,
      createdAt: seedTime,
    },
    {
      id: "addr_karim_work",
      ownerUserId: "usr_drv_karim",
      label: "Work",
      addressLine: "Smart Village, Building B4",
      city: "Giza",
      isDefault: false,
      createdAt: seedTime,
    },
    {
      id: "addr_salma_home",
      ownerUserId: "usr_drv_salma",
      label: "Home",
      addressLine: "22 Mohi El-Din Abou El-Ezz, Dokki",
      city: "Giza",
      isDefault: true,
      createdAt: seedTime,
    },
  ];
}

export function getInitialSavedCards(): SavedPaymentCardRecord[] {
  return [
    {
      id: "card_karim_visa",
      ownerUserId: "usr_drv_karim",
      brand: "Visa",
      holderName: "Karim Mansour",
      last4: "4242",
      expiry: "08/29",
      isDefault: true,
    },
    {
      id: "card_salma_mc",
      ownerUserId: "usr_drv_salma",
      brand: "Mastercard",
      holderName: "Salma Hassan",
      last4: "8819",
      expiry: "11/28",
      isDefault: true,
    },
  ];
}

export function getInitialNotifications(): UserNotificationRecord[] {
  return [
    {
      id: "notif_karim_1",
      userId: "usr_drv_karim",
      title: {
        en: "Ahmed Said is on the way",
        ar: "أحمد سعيد في الطريق إليك",
      },
      body: {
        en: "Estimated arrival in 12 minutes for booking #VYR1024.",
        ar: "الوقت المتوقع للوصول ١٢ دقيقة للحجز #VYR1024.",
      },
      category: "booking",
      unread: true,
      href: "/driver/bookings",
      createdAt: "2026-12-06T12:15:00.000Z",
    },
    {
      id: "notif_karim_2",
      userId: "usr_drv_karim",
      title: {
        en: "Engine scan needs attention",
        ar: "نتائج فحص المحرك تحتاج متابعة",
      },
      body: {
        en: "Code P0300 detected on Hyundai Elantra CN7. Review recommended steps.",
        ar: "تم رصد الكود P0300 في هيونداي إلنترا CN7. راجع الخطوات الموصى بها.",
      },
      category: "diagnostic",
      unread: false,
      href: "/driver/scans",
      createdAt: "2026-12-05T10:30:00.000Z",
    },
  ];
}

export function getInitialChatThreads(): ChatThreadRecord[] {
  return [
    {
      id: "thr_karim_ahmed",
      ownerUserId: "usr_drv_karim",
      peerId: "mech_ahmed_said",
      peerName: { en: "Ahmed Said", ar: "أحمد سعيد" },
      peerRoleLabel: { en: "Certified Mechanic", ar: "ميكانيكي معتمد" },
      peerType: "mechanic",
      unreadCount: 1,
      updatedAt: "2026-12-06T12:12:00.000Z",
      messages: [
        {
          id: "msg_1",
          senderType: "peer",
          senderName: { en: "Ahmed Said", ar: "أحمد سعيد" },
          text: "Hi Karim, I am 12 minutes away with the brake inspection kit.",
          createdAt: "2026-12-06T12:12:00.000Z",
        },
      ],
    },
    {
      id: "thr_karim_salam",
      ownerUserId: "usr_drv_karim",
      peerId: "mech_mohamed_salam",
      peerName: { en: "Mohamed Salam", ar: "محمد سلام" },
      peerRoleLabel: { en: "Certified Mechanic", ar: "ميكانيكي معتمد" },
      peerType: "mechanic",
      unreadCount: 0,
      updatedAt: "2026-11-28T13:35:00.000Z",
      messages: [
        {
          id: "msg_2",
          senderType: "peer",
          senderName: { en: "Mohamed Salam", ar: "محمد سلام" },
          text: "Your synthetic oil change receipt is ready in Service History.",
          createdAt: "2026-11-28T13:35:00.000Z",
        },
      ],
    },
    {
      id: "thr_karim_ai",
      ownerUserId: "usr_drv_karim",
      peerId: "veyro_ai",
      peerName: { en: "VEYRO AI Assistant", ar: "مساعد VEYRO الذكي" },
      peerRoleLabel: { en: "Diagnostic Guidance", ar: "توجيه الأعطال" },
      peerType: "ai",
      unreadCount: 0,
      updatedAt: "2026-12-05T10:00:00.000Z",
      messages: [
        {
          id: "msg_3",
          senderType: "ai",
          senderName: { en: "VEYRO AI", ar: "مساعد VEYRO" },
          text: "Ask me about OBD-II codes, dashboard warning lights, or service estimates.",
          createdAt: "2026-12-05T10:00:00.000Z",
        },
      ],
    },
    {
      id: "thr_karim_support",
      ownerUserId: "usr_drv_karim",
      peerId: "veyro_support",
      peerName: { en: "VEYRO Support", ar: "دعم VEYRO" },
      peerRoleLabel: { en: "24/7 Care Team", ar: "فريق الدعم" },
      peerType: "support",
      unreadCount: 0,
      updatedAt: "2026-12-01T09:00:00.000Z",
      messages: [
        {
          id: "msg_4",
          senderType: "peer",
          senderName: { en: "VEYRO Support", ar: "دعم VEYRO" },
          text: "Welcome to VEYRO Support! How can we help with your booking or vehicle?",
          createdAt: "2026-12-01T09:00:00.000Z",
        },
      ],
    },
  ];
}
