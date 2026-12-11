import { Injectable, NotFoundException } from "@nestjs/common";
import {
  OnboardingStatus,
  type Prisma,
  ServiceLifecycleStatus,
} from "@prisma/client";
import { PrismaService } from "../../prisma/prisma.service";
import {
  buildPublicServiceListingStrict,
  mapCategoryDto,
} from "../provider/stage4-mappers.util";

export interface PublicDirectoryFilters {
  query?: string;
  categoryId?: string;
  governorate?: string;
}

@Injectable()
export class PublicDirectoryService {
  constructor(private readonly prisma: PrismaService) {}

  async listPublishedServices(filters?: PublicDirectoryFilters) {
    const [services, profiles, categories, revisions, settings] =
      await Promise.all([
        this.prisma.providerService.findMany({
          where: {
            status: ServiceLifecycleStatus.published,
            approvedRevisionId: { not: null },
          },
          orderBy: { updatedAt: "desc" },
        }),
        this.prisma.providerProfile.findMany({
          where: {
            onboardingStatus: OnboardingStatus.approved,
            suspended: false,
          },
        }),
        this.prisma.serviceCategory.findMany({
          where: { active: true },
          orderBy: { nameEn: "asc" },
        }),
        this.prisma.serviceRevision.findMany(),
        this.prisma.platformSetting.findFirst({ orderBy: { updatedAt: "asc" } }),
      ]);

    const profileMap = new Map(profiles.map((p) => [p.id, p]));
    const categoryMap = new Map(categories.map((c) => [c.id, c]));
    const revisionMap = new Map(revisions.map((r) => [r.id, r]));
    const showContactButtons = settings?.directoryShowContactButtons ?? true;

    const allListings = services
      .map((service) => {
        const approvedRevision = service.approvedRevisionId
          ? revisionMap.get(service.approvedRevisionId)
          : undefined;
        const resolvedCatId =
          approvedRevision?.categoryIdSnapshot ?? service.categoryId;
        return buildPublicServiceListingStrict({
          service,
          approvedRevision,
          profile: profileMap.get(service.providerProfileId),
          category: categoryMap.get(resolvedCatId),
          showContactButtons,
        });
      })
      .filter((item): item is NonNullable<typeof item> => item !== null);

    const governoratesMap = new Map<string, { en: string; ar: string }>();
    for (const item of allListings) {
      const key = item.governorateSnapshot.en;
      if (!governoratesMap.has(key)) {
        governoratesMap.set(key, item.governorateSnapshot);
      }
    }

    const normalizedQuery = filters?.query?.trim().toLowerCase() ?? "";
    const categoryId = filters?.categoryId?.trim() ?? "";
    const governorate = filters?.governorate?.trim().toLowerCase() ?? "";

    const filtered = allListings.filter((item) => {
      if (categoryId && categoryId !== "all") {
        if (item.categoryIdSnapshot !== categoryId) return false;
      }
      if (governorate && governorate !== "all") {
        const govEn = item.governorateSnapshot.en.toLowerCase();
        const govAr = item.governorateSnapshot.ar.toLowerCase();
        const region = item.providerProfile.mapRegion?.toLowerCase() ?? "";
        if (
          govEn !== governorate &&
          govAr !== governorate &&
          region !== governorate &&
          !govEn.includes(governorate) &&
          !govAr.includes(governorate)
        ) {
          return false;
        }
      }
      if (normalizedQuery) {
        const haystack = [
          item.titleSnapshot.en,
          item.titleSnapshot.ar,
          item.descriptionSnapshot.en,
          item.descriptionSnapshot.ar,
          item.providerProfile.workshopName.en,
          item.providerProfile.workshopName.ar,
          item.governorateSnapshot.en,
          item.governorateSnapshot.ar,
          item.category?.name.en ?? "",
          item.category?.name.ar ?? "",
        ]
          .join(" ")
          .toLowerCase();
        if (!haystack.includes(normalizedQuery)) return false;
      }
      return true;
    });

    return {
      services: filtered,
      categories: categories.map(mapCategoryDto),
      governorates: Array.from(governoratesMap.values()),
      totalPublishedCount: allListings.length,
      directoryPageSize: settings?.directoryPageSize ?? 8,
      directoryShowContactButtons: showContactButtons,
      maintenanceMode: settings?.maintenanceMode ?? false,
    };
  }

  async getPublishedServiceById(serviceId: string, db: Prisma.TransactionClient = this.prisma) {
    const service = await db.providerService.findUnique({
      where: { id: serviceId },
    });
    if (
      !service ||
      service.status !== ServiceLifecycleStatus.published ||
      !service.approvedRevisionId
    ) {
      throw new NotFoundException({
        error: "SERVICE_NOT_FOUND",
        message: "Published service listing was not found.",
        localizedMessage: {
          en: "Published service listing was not found.",
          ar: "الخدمة المنشورة غير موجودة أو لم تعد متاحة.",
        },
      });
    }

    const [profile, approvedRevision, settings] = await Promise.all([
      db.providerProfile.findUnique({
        where: { id: service.providerProfileId },
      }),
      db.serviceRevision.findUnique({
        where: { id: service.approvedRevisionId },
      }),
      db.platformSetting.findFirst({ orderBy: { updatedAt: "asc" } }),
    ]);

    const resolvedCatId =
      approvedRevision?.categoryIdSnapshot ?? service.categoryId;
    const category = await db.serviceCategory.findUnique({
      where: { id: resolvedCatId },
    });

    const listing = buildPublicServiceListingStrict({
      service,
      approvedRevision,
      profile,
      category,
      showContactButtons: settings?.directoryShowContactButtons ?? true,
    });

    if (!listing) {
      throw new NotFoundException({
        error: "SERVICE_NOT_FOUND",
        message: "Published service listing was not found.",
        localizedMessage: {
          en: "Published service listing was not found.",
          ar: "الخدمة المنشورة غير موجودة أو لم تعد متاحة.",
        },
      });
    }

    return listing;
  }
}
