
import { prisma } from "../lib/prisma.js";

export async function getDashboardStats(userId: string) {
  // 1. Get the total number of investigations.
  const totalInvestigations = await prisma.investigation.count({
    where: { userId }
  });

  // 2. Count active investigations.
  const activeInvestigations = await prisma.investigation.count({
    where: {
      userId,
      status: "Active"
    }
  });

  // 3. Count resolved investigations.
  const resolvedInvestigations = await prisma.investigation.count({
    where: {
      userId,
      status: "Resolved"
    }
  });

  // 4. Group investigations by severity.
  const severityGroups = await prisma.investigation.groupBy({
    by: ["severity"],
    where: { userId },
    _count: {
      _all: true
    }
  });

  // Always return all four severity levels,
  // even when a level has zero investigations.
  const severityBreakdown = {
    Critical: 0,
    High: 0,
    Medium: 0,
    Low: 0
  };

  for (const group of severityGroups) {
    const severity = group.severity as keyof typeof severityBreakdown;

    if (severity in severityBreakdown) {
      severityBreakdown[severity] = group._count._all;
    }
  }

  // 5. Get the five most recently updated investigations.
  const recentInvestigations = await prisma.investigation.findMany({
    where: { userId },
    orderBy: {
      updatedAt: "desc"
    },
    take: 5,
    select: {
      id: true,
      code: true,
      title: true,
      category: true,
      severity: true,
      language: true,
      status: true,
      createdAt: true,
      updatedAt: true,
      resolvedAt: true,
      rootCause: true,
      _count: {
        select: {
          evidence: true
        }
      }
    }
  });

  // 6. Calculate the resolution rate.
  const resolutionRate =
    totalInvestigations === 0
      ? 0
      : Number(
          ((resolvedInvestigations / totalInvestigations) * 100).toFixed(2)
        );

  // 7. Calculate average resolution time.
  const resolvedRecords = await prisma.investigation.findMany({
    where: {
      userId,
      status: "Resolved",
      resolvedAt: {
        not: null
      }
    },
    select: {
      createdAt: true,
      resolvedAt: true
    }
  });

  let averageResolutionTimeHours = 0;

  if (resolvedRecords.length > 0) {
    const totalResolutionTime = resolvedRecords.reduce((total, record) => {
      const duration =
        record.resolvedAt!.getTime() - record.createdAt.getTime();

      return total + duration;
    }, 0);

    const averageMilliseconds =
      totalResolutionTime / resolvedRecords.length;

    averageResolutionTimeHours = Number(
      (averageMilliseconds / (1000 * 60 * 60)).toFixed(2)
    );
  }

  return {
    overview: {
      totalInvestigations,
      activeInvestigations,
      resolvedInvestigations,
      resolutionRate
    },
    severityBreakdown,
    recentInvestigations,
    resolutionStats: {
      averageResolutionTimeHours,
      averageResolutionTimeDays: Number(
        (averageResolutionTimeHours / 24).toFixed(2)
      ),
      resolvedCount: resolvedRecords.length
    }
  };
}
