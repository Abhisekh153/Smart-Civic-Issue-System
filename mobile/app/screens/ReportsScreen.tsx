
import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  Image,
  Modal,
  RefreshControl,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { supabase } from "../config/supabase";
import { COLORS as C } from "../../constants/theme";

const BUCKET = "civic-reports";

type ReportStatus =
  | "submitted"
  | "under_review"
  | "in_progress"
  | "resolved"
  | "rejected";

type ReportImage = {
  id: string;
  image_path: string;
  sort_order: number;
  imageUrl: string | null;
};

type Report = {
  id: string;
  description: string | null;
  image_path: string | null;
  latitude: number | null;
  longitude: number | null;
  address: string | null;
  category: string | null;
  severity: string | null;
  status: ReportStatus;
  created_at: string;
  images: ReportImage[];
};

type DatabaseImage = {
  id: string;
  image_path: string;
  sort_order: number;
};

type DatabaseReport = {
  id: string;
  description: string | null;
  image_path: string | null;
  latitude: number | null;
  longitude: number | null;
  address: string | null;
  category: string | null;
  severity: string | null;
  status: ReportStatus;
  created_at: string;
  civic_report_images?: DatabaseImage[];
};

type FilterType =
  | "all"
  | "submitted"
  | "under_review"
  | "in_progress"
  | "resolved"
  | "rejected";

const FILTERS: { label: string; value: FilterType }[] = [
  { label: "All", value: "all" },
  { label: "Submitted", value: "submitted" },
  { label: "Under Review", value: "under_review" },
  { label: "In Progress", value: "in_progress" },
  { label: "Resolved", value: "resolved" },
  { label: "Rejected", value: "rejected" },
];

const STATUS_LABELS: Record<ReportStatus, string> = {
  submitted: "Submitted",
  under_review: "Under Review",
  in_progress: "In Progress",
  resolved: "Resolved",
  rejected: "Rejected",
};

const STATUS_COLORS: Record<ReportStatus, string> = {
  submitted: C.primary,
  under_review: C.warning,
  in_progress: "#D68A24",
  resolved: C.success,
  rejected: C.danger,
};

const formatDate = (date: string) => {
  const parsed = new Date(date);

  if (Number.isNaN(parsed.getTime())) {
    return "Date unavailable";
  }

  return parsed.toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
};

const formatStatus = (status: string) => {
  return STATUS_LABELS[status as ReportStatus] ?? status;
};

const formatSeverity = (severity: string | null) => {
  if (!severity) return "Not specified";

  return severity.charAt(0).toUpperCase() + severity.slice(1);
};

const getStatusColor = (status: ReportStatus) => {
  return STATUS_COLORS[status] ?? C.muted;
};

const ReportsScreen = () => {
  const [reports, setReports] = useState<Report[]>([]);
  const [selectedReport, setSelectedReport] = useState<Report | null>(null);
  const [activeFilter, setActiveFilter] = useState<FilterType>("all");
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");

  // Load reports belonging to the currently authenticated citizen.
  const fetchReports = useCallback(async (showLoader = true) => {
    if (showLoader) setLoading(true);

    setErrorMessage("");

    try {
      const {
        data: { user },
        error: authError,
      } = await supabase.auth.getUser();

      if (authError) throw authError;

      if (!user) {
        setReports([]);
        setErrorMessage("Please log in to view your reports.");
        return;
      }

      const { data, error } = await supabase
        .from("civic_reports")
        .select(`
          id,
          description,
          image_path,
          latitude,
          longitude,
          address,
          category,
          severity,
          status,
          created_at,
          civic_report_images (
            id,
            image_path,
            sort_order
          )
        `)
        .eq("user_id", user.id)
        .order("created_at", { ascending: false });

      if (error) throw error;

      const databaseReports = (data ?? []) as unknown as DatabaseReport[];

      // Generate signed URLs for the private report images.
      const formattedReports: Report[] = await Promise.all(
        databaseReports.map(async (report) => {
          const databaseImages = [
            ...(report.civic_report_images ?? []),
          ].sort((a, b) => a.sort_order - b.sort_order);

          // Support older reports that have image_path but no image records.
          if (
            databaseImages.length === 0 &&
            report.image_path &&
            report.image_path !== "pending"
          ) {
            databaseImages.push({
              id: `${report.id}-legacy`,
              image_path: report.image_path,
              sort_order: 0,
            });
          }

          const images: ReportImage[] = await Promise.all(
            databaseImages.map(async (image) => {
              try {
                const { data: signed, error: signedError } =
                  await supabase.storage
                    .from(BUCKET)
                    .createSignedUrl(image.image_path, 3600);

                if (signedError) {
                  console.warn(
                    "Could not create image URL:",
                    image.image_path,
                    signedError.message
                  );
                }

                return {
                  id: image.id,
                  image_path: image.image_path,
                  sort_order: image.sort_order,
                  imageUrl: signed?.signedUrl ?? null,
                };
              } catch (imageError) {
                console.warn(
                  "Image URL error:",
                  image.image_path,
                  imageError
                );

                return {
                  id: image.id,
                  image_path: image.image_path,
                  sort_order: image.sort_order,
                  imageUrl: null,
                };
              }
            })
          );

          return {
            id: report.id,
            description: report.description,
            image_path: report.image_path,
            latitude: report.latitude,
            longitude: report.longitude,
            address: report.address,
            category: report.category,
            severity: report.severity,
            status: report.status,
            created_at: report.created_at,
            images,
          };
        })
      );

      setReports(formattedReports);
    } catch (error) {
      console.error("Error loading reports:", error);

      const message =
        error instanceof Error
          ? error.message
          : "Something went wrong while loading your reports.";

      setErrorMessage(message);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    fetchReports();
  }, [fetchReports]);

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    fetchReports(false);
  }, [fetchReports]);

  // Calculate dashboard statistics from actual database records.
  const statistics = useMemo(() => {
    const total = reports.length;

    const submitted = reports.filter(
      (report) => report.status === "submitted"
    ).length;

    const underReview = reports.filter(
      (report) => report.status === "under_review"
    ).length;

    const inProgress = reports.filter(
      (report) => report.status === "in_progress"
    ).length;

    const resolved = reports.filter(
      (report) => report.status === "resolved"
    ).length;

    const rejected = reports.filter(
      (report) => report.status === "rejected"
    ).length;

    const completedPercentage =
      total > 0 ? Math.round((resolved / total) * 100) : 0;

    return {
      total,
      submitted,
      underReview,
      inProgress,
      resolved,
      rejected,
      completedPercentage,
    };
  }, [reports]);

  const filteredReports = useMemo(() => {
    if (activeFilter === "all") return reports;

    return reports.filter(
      (report) => report.status === activeFilter
    );
  }, [reports, activeFilter]);

  const renderStatCard = (
    title: string,
    value: number,
    icon: keyof typeof Ionicons.glyphMap,
    color: string
  ) => (
    <View style={styles.statCard}>
      <View
        style={[
          styles.statIcon,
          { backgroundColor: `${color}18` },
        ]}
      >
        <Ionicons name={icon} size={21} color={color} />
      </View>

      <Text style={styles.statValue}>{value}</Text>
      <Text style={styles.statLabel}>{title}</Text>
    </View>
  );

  const renderReportCard = ({ item }: { item: Report }) => {
    const statusColor = getStatusColor(item.status);
    const firstImage = item.images.find((image) => image.imageUrl);

    return (
      <TouchableOpacity
        style={styles.reportCard}
        activeOpacity={0.85}
        onPress={() => setSelectedReport(item)}
      >
        <View style={styles.reportTop}>
          {firstImage?.imageUrl ? (
            <Image
              source={{ uri: firstImage.imageUrl }}
              style={styles.reportImage}
            />
          ) : (
            <View style={styles.imagePlaceholder}>
              <Ionicons
                name="image-outline"
                size={29}
                color={C.muted}
              />
            </View>
          )}

          <View style={styles.reportMain}>
            <Text style={styles.reportCategory} numberOfLines={1}>
              {item.category || "Uncategorized"}
            </Text>

            <Text style={styles.reportDate}>
              {formatDate(item.created_at)}
            </Text>

            <View
              style={[
                styles.statusBadge,
                { backgroundColor: `${statusColor}18` },
              ]}
            >
              <View
                style={[
                  styles.statusDot,
                  { backgroundColor: statusColor },
                ]}
              />
              <Text
                style={[
                  styles.statusText,
                  { color: statusColor },
                ]}
              >
                {formatStatus(item.status)}
              </Text>
            </View>
          </View>

          <Ionicons
            name="chevron-forward"
            size={20}
            color={C.muted}
          />
        </View>

        {item.description ? (
          <Text style={styles.reportDescription} numberOfLines={2}>
            {item.description}
          </Text>
        ) : null}

        <View style={styles.reportFooter}>
          <View style={styles.footerItem}>
            <Ionicons
              name="alert-circle-outline"
              size={15}
              color={C.muted}
            />
            <Text style={styles.footerText}>
              {formatSeverity(item.severity)}
            </Text>
          </View>

          <View style={styles.footerItem}>
            <Ionicons
              name="images-outline"
              size={15}
              color={C.muted}
            />
            <Text style={styles.footerText}>
              {item.images.length} photo
              {item.images.length === 1 ? "" : "s"}
            </Text>
          </View>

          <Text style={styles.reportId}>
            #{item.id.slice(0, 8).toUpperCase()}
          </Text>
        </View>

        <View style={styles.viewDetails}>
          <Text style={styles.viewDetailsText}>
            View report details
          </Text>
          <Ionicons
            name="arrow-forward"
            size={15}
            color={C.primary}
          />
        </View>
      </TouchableOpacity>
    );
  };

  const renderHeader = () => (
    <View>
      <View style={styles.headingContainer}>
        <Text style={styles.heading}>My Reports</Text>
        <Text style={styles.subheading}>
          Track your submitted civic complaints.
        </Text>
      </View>

      <View style={styles.statsGrid}>
        {renderStatCard(
          "Total Reports",
          statistics.total,
          "document-text-outline",
          C.primary
        )}

        {renderStatCard(
          "In Progress",
          statistics.inProgress,
          "time-outline",
          "#D68A24"
        )}

        {renderStatCard(
          "Under Review",
          statistics.underReview,
          "eye-outline",
          C.warning
        )}

        {renderStatCard(
          "Resolved",
          statistics.resolved,
          "checkmark-circle-outline",
          C.success
        )}
      </View>

      <View style={styles.progressCard}>
        <View style={styles.progressHeading}>
          <View>
            <Text style={styles.progressTitle}>
              Overall Resolution Progress
            </Text>
            <Text style={styles.progressSubtitle}>
              {statistics.resolved} of {statistics.total} reports resolved
            </Text>
          </View>

          <Text style={styles.progressPercentage}>
            {statistics.completedPercentage}%
          </Text>
        </View>

        <View style={styles.progressTrack}>
          <View
            style={[
              styles.progressFill,
              {
                width: `${statistics.completedPercentage}%`,
              },
            ]}
          />
        </View>

        <View style={styles.progressLegend}>
          <Text style={styles.progressLegendText}>
            {statistics.submitted} submitted
          </Text>
          <Text style={styles.progressLegendText}>
            {statistics.rejected} rejected
          </Text>
        </View>
      </View>

      <View style={styles.sectionHeading}>
        <Text style={styles.sectionTitle}>Your Complaints</Text>
        <Text style={styles.reportCount}>
          {filteredReports.length} report
          {filteredReports.length === 1 ? "" : "s"}
        </Text>
      </View>

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.filterContainer}
      >
        {FILTERS.map((filter) => {
          const active = activeFilter === filter.value;

          return (
            <TouchableOpacity
              key={filter.value}
              onPress={() => setActiveFilter(filter.value)}
              style={[
                styles.filterButton,
                active && styles.activeFilterButton,
              ]}
            >
              <Text
                style={[
                  styles.filterText,
                  active && styles.activeFilterText,
                ]}
              >
                {filter.label}
              </Text>
            </TouchableOpacity>
          );
        })}
      </ScrollView>
    </View>
  );

  const renderEmpty = () => (
    <View style={styles.emptyContainer}>
      <Ionicons
        name="document-text-outline"
        size={55}
        color={C.muted}
      />

      <Text style={styles.emptyTitle}>
        {activeFilter === "all"
          ? "No reports yet"
          : "No reports in this category"}
      </Text>

      <Text style={styles.emptyDescription}>
        {activeFilter === "all"
          ? "Your submitted civic complaints will appear here."
          : "Try selecting another status filter."}
      </Text>
    </View>
  );

  const renderDetailsModal = () => {
    if (!selectedReport) return null;

    const report = selectedReport;
    const statusColor = getStatusColor(report.status);

    return (
      <Modal
        visible={!!selectedReport}
        animationType="slide"
        presentationStyle="pageSheet"
        onRequestClose={() => setSelectedReport(null)}
      >
        <View style={styles.modalContainer}>
          <View style={styles.modalHeader}>
            <Text style={styles.modalTitle}>Report Details</Text>

            <TouchableOpacity
              onPress={() => setSelectedReport(null)}
              style={styles.closeButton}
            >
              <Ionicons
                name="close"
                size={25}
                color={C.text}
              />
            </TouchableOpacity>
          </View>

          <ScrollView
            showsVerticalScrollIndicator={false}
            contentContainerStyle={styles.modalContent}
          >
            <Text style={styles.detailCategory}>
              {report.category || "Uncategorized"}
            </Text>

            <View
              style={[
                styles.statusBadge,
                {
                  backgroundColor: `${statusColor}18`,
                  alignSelf: "flex-start",
                  marginTop: 10,
                },
              ]}
            >
              <View
                style={[
                  styles.statusDot,
                  { backgroundColor: statusColor },
                ]}
              />
              <Text
                style={[
                  styles.statusText,
                  { color: statusColor },
                ]}
              >
                {formatStatus(report.status)}
              </Text>
            </View>

            <Text style={styles.detailDate}>
              Submitted on {formatDate(report.created_at)}
            </Text>

            <View style={styles.detailSection}>
              <Text style={styles.detailSectionTitle}>
                Report Description
              </Text>
              <Text style={styles.detailBody}>
                {report.description || "No description provided."}
              </Text>
            </View>

            <View style={styles.detailSection}>
              <Text style={styles.detailSectionTitle}>
                Severity
              </Text>
              <Text style={styles.detailBody}>
                {formatSeverity(report.severity)}
              </Text>
            </View>

            <View style={styles.detailSection}>
              <Text style={styles.detailSectionTitle}>
                Uploaded Photographs ({report.images.length})
              </Text>

              {report.images.length > 0 ? (
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                >
                  {report.images.map((image) => (
                    <View
                      key={image.id}
                      style={styles.detailImageContainer}
                    >
                      {image.imageUrl ? (
                        <Image
                          source={{ uri: image.imageUrl }}
                          style={styles.detailImage}
                        />
                      ) : (
                        <View style={styles.detailImagePlaceholder}>
                          <Ionicons
                            name="image-outline"
                            size={30}
                            color={C.muted}
                          />
                          <Text style={styles.unavailableText}>
                            Image unavailable
                          </Text>
                        </View>
                      )}
                    </View>
                  ))}
                </ScrollView>
              ) : (
                <Text style={styles.detailBody}>
                  No photographs attached.
                </Text>
              )}
            </View>

            <View style={styles.detailSection}>
              <Text style={styles.detailSectionTitle}>
                Location
              </Text>

              {report.address ? (
                <Text style={styles.detailBody}>
                  {report.address}
                </Text>
              ) : null}

              {report.latitude !== null &&
              report.longitude !== null ? (
                <View style={styles.locationRow}>
                  <Ionicons
                    name="location-outline"
                    size={19}
                    color={C.primary}
                  />
                  <Text style={styles.detailBody}>
                    {report.latitude.toFixed(6)},{" "}
                    {report.longitude.toFixed(6)}
                  </Text>
                </View>
              ) : !report.address ? (
                <Text style={styles.detailBody}>
                  No location information available.
                </Text>
              ) : null}
            </View>

            <View style={styles.detailSection}>
              <Text style={styles.detailSectionTitle}>
                Report ID
              </Text>
              <Text style={styles.detailBody}>
                {report.id}
              </Text>
            </View>

            <View style={styles.departmentNotice}>
              <Ionicons
                name="business-outline"
                size={22}
                color={C.primary}
              />
              <View style={{ flex: 1 }}>
                <Text style={styles.departmentNoticeTitle}>
                  Department Assignment
                </Text>
                <Text style={styles.departmentNoticeText}>
                  Department assignment details will appear here once
                  the department management module is connected.
                </Text>
              </View>
            </View>
          </ScrollView>
        </View>
      </Modal>
    );
  };

  if (loading) {
    return (
      <View style={styles.loadingContainer}>
        <ActivityIndicator size="large" color={C.primary} />
        <Text style={styles.loadingText}>
          Loading your reports...
        </Text>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <StatusBar
        barStyle="dark-content"
        backgroundColor={C.background}
      />

      {errorMessage ? (
        <View style={styles.errorContainer}>
          <Ionicons
            name="alert-circle-outline"
            size={35}
            color={C.danger}
          />
          <Text style={styles.errorText}>{errorMessage}</Text>

          <TouchableOpacity
            style={styles.retryButton}
            onPress={() => fetchReports()}
          >
            <Text style={styles.retryText}>Try Again</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <FlatList
          data={filteredReports}
          keyExtractor={(item) => item.id}
          renderItem={renderReportCard}
          ListHeaderComponent={renderHeader}
          ListEmptyComponent={renderEmpty}
          contentContainerStyle={styles.listContent}
          showsVerticalScrollIndicator={false}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={onRefresh}
              tintColor={C.primary}
              colors={[C.primary]}
            />
          }
        />
      )}

      {renderDetailsModal()}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: C.background,
  },

  loadingContainer: {
    flex: 1,
    backgroundColor: C.background,
    alignItems: "center",
    justifyContent: "center",
    gap: 12,
  },

  loadingText: {
    color: C.muted,
    fontSize: 14,
  },

  listContent: {
    paddingHorizontal: 18,
    paddingTop: 18,
    paddingBottom: 35,
    flexGrow: 1,
  },

  headingContainer: {
    marginBottom: 20,
  },

  heading: {
    color: C.text,
    fontSize: 26,
    fontWeight: "800",
  },

  subheading: {
    color: C.muted,
    fontSize: 14,
    marginTop: 5,
  },

  statsGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "space-between",
    gap: 10,
    marginBottom: 18,
  },

  statCard: {
    width: "48%",
    backgroundColor: C.surface,
    borderWidth: 1,
    borderColor: C.border,
    borderRadius: 15,
    padding: 14,
  },

  statIcon: {
    width: 39,
    height: 39,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 11,
  },

  statValue: {
    color: C.text,
    fontSize: 25,
    fontWeight: "800",
  },

  statLabel: {
    color: C.muted,
    fontSize: 12,
    marginTop: 4,
  },

  progressCard: {
    backgroundColor: C.surface,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: C.border,
    padding: 16,
    marginBottom: 25,
  },

  progressHeading: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },

  progressTitle: {
    fontSize: 15,
    fontWeight: "700",
    color: C.text,
  },

  progressSubtitle: {
    fontSize: 12,
    color: C.muted,
    marginTop: 5,
  },

  progressPercentage: {
    color: C.success,
    fontSize: 23,
    fontWeight: "800",
  },

  progressTrack: {
    height: 10,
    backgroundColor: C.border,
    borderRadius: 10,
    overflow: "hidden",
    marginTop: 17,
  },

  progressFill: {
    height: "100%",
    backgroundColor: C.success,
    borderRadius: 10,
  },

  progressLegend: {
    flexDirection: "row",
    justifyContent: "space-between",
    marginTop: 10,
  },

  progressLegendText: {
    color: C.muted,
    fontSize: 11,
  },

  sectionHeading: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 14,
  },

  sectionTitle: {
    color: C.text,
    fontSize: 19,
    fontWeight: "800",
  },

  reportCount: {
    color: C.muted,
    fontSize: 12,
  },

  filterContainer: {
    gap: 8,
    paddingBottom: 17,
  },

  filterButton: {
    paddingHorizontal: 15,
    paddingVertical: 9,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: C.border,
    backgroundColor: C.surface,
  },

  activeFilterButton: {
    backgroundColor: C.primary,
    borderColor: C.primary,
  },

  filterText: {
    fontSize: 12,
    fontWeight: "600",
    color: C.muted,
  },

  activeFilterText: {
    color: C.white,
  },

  reportCard: {
    backgroundColor: C.surface,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: C.border,
    padding: 14,
    marginBottom: 13,
  },

  reportTop: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },

  reportImage: {
    width: 75,
    height: 75,
    borderRadius: 11,
    backgroundColor: C.border,
  },

  imagePlaceholder: {
    width: 75,
    height: 75,
    borderRadius: 11,
    backgroundColor: C.background,
    alignItems: "center",
    justifyContent: "center",
  },

  reportMain: {
    flex: 1,
    gap: 5,
  },

  reportCategory: {
    color: C.text,
    fontSize: 15,
    fontWeight: "700",
  },

  reportDate: {
    color: C.muted,
    fontSize: 11,
  },

  statusBadge: {
    flexDirection: "row",
    alignItems: "center",
    alignSelf: "flex-start",
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 20,
    gap: 6,
  },

  statusDot: {
    width: 7,
    height: 7,
    borderRadius: 5,
  },

  statusText: {
    fontSize: 10,
    fontWeight: "700",
  },

  reportDescription: {
    color: C.text,
    fontSize: 13,
    lineHeight: 19,
    marginTop: 13,
  },

  reportFooter: {
    flexDirection: "row",
    alignItems: "center",
    gap: 13,
    borderTopWidth: 1,
    borderTopColor: C.border,
    marginTop: 13,
    paddingTop: 11,
  },

  footerItem: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
  },

  footerText: {
    color: C.muted,
    fontSize: 11,
  },

  reportId: {
    color: C.muted,
    fontSize: 10,
    marginLeft: "auto",
  },

  viewDetails: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "flex-end",
    gap: 6,
    marginTop: 12,
  },

  viewDetailsText: {
    color: C.primary,
    fontSize: 12,
    fontWeight: "700",
  },

  emptyContainer: {
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 45,
    paddingHorizontal: 20,
  },

  emptyTitle: {
    color: C.text,
    fontSize: 17,
    fontWeight: "700",
    marginTop: 15,
  },

  emptyDescription: {
    color: C.muted,
    fontSize: 13,
    textAlign: "center",
    marginTop: 7,
    lineHeight: 19,
  },

  errorContainer: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: 25,
    gap: 12,
  },

  errorText: {
    color: C.text,
    fontSize: 14,
    textAlign: "center",
  },

  retryButton: {
    backgroundColor: C.primary,
    paddingHorizontal: 22,
    paddingVertical: 11,
    borderRadius: 10,
    marginTop: 8,
  },

  retryText: {
    color: C.white,
    fontWeight: "700",
  },

  modalContainer: {
    flex: 1,
    backgroundColor: C.background,
  },

  modalHeader: {
    paddingHorizontal: 20,
    paddingVertical: 16,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    borderBottomWidth: 1,
    borderBottomColor: C.border,
  },

  modalTitle: {
    color: C.text,
    fontSize: 19,
    fontWeight: "800",
  },

  closeButton: {
    width: 38,
    height: 38,
    borderRadius: 20,
    backgroundColor: C.surface,
    alignItems: "center",
    justifyContent: "center",
  },

  modalContent: {
    padding: 20,
    paddingBottom: 45,
  },

  detailCategory: {
    color: C.text,
    fontSize: 23,
    fontWeight: "800",
  },

  detailDate: {
    color: C.muted,
    fontSize: 12,
    marginTop: 10,
  },

  detailSection: {
    marginTop: 25,
  },

  detailSectionTitle: {
    color: C.text,
    fontSize: 15,
    fontWeight: "800",
    marginBottom: 10,
  },

  detailBody: {
    color: C.muted,
    fontSize: 13,
    lineHeight: 21,
  },

  detailImageContainer: {
    marginRight: 11,
  },

  detailImage: {
    width: 210,
    height: 165,
    borderRadius: 13,
    backgroundColor: C.border,
  },

  detailImagePlaceholder: {
    width: 210,
    height: 165,
    borderRadius: 13,
    backgroundColor: C.surface,
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
  },

  unavailableText: {
    color: C.muted,
    fontSize: 11,
  },

  locationRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
  },

  departmentNotice: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 12,
    backgroundColor: C.surface,
    borderWidth: 1,
    borderColor: C.border,
    borderRadius: 13,
    padding: 14,
    marginTop: 25,
  },

  departmentNoticeTitle: {
    color: C.text,
    fontSize: 13,
    fontWeight: "700",
  },

  departmentNoticeText: {
    color: C.muted,
    fontSize: 12,
    lineHeight: 18,
    marginTop: 5,
  },
});

export default ReportsScreen;
