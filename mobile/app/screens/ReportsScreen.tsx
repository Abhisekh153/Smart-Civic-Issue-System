
import React, { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  Image,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { supabase } from "../config/supabase";
import { COLORS } from "../../constants/theme";

const BUCKET = "civic-reports";

type ReportImage = {
  id: string;
  image_path: string;
  sort_order: number;
  imageUrl: string | null;
};

type Report = {
  id: string;
  description: string | null;
  latitude: number | null;
  longitude: number | null;
  category: string | null;
  severity: string | null;
  status: string;
  created_at: string;
  images: ReportImage[];
};

const statusLabel = (status: string) => {
  switch (status) {
    case "under_review": return "Under review";
    case "in_progress": return "In progress";
    case "resolved": return "Resolved";
    case "rejected": return "Rejected";
    default: return "Submitted";
  }
};

const statusColor = (status: string) => {
  switch (status) {
    case "resolved": return COLORS.success;
    case "rejected": return COLORS.danger;
    case "in_progress":
    case "under_review": return COLORS.warning;
    default: return COLORS.primary;
  }
};

export default function ReportsScreen() {
  const [reports, setReports] = useState<Report[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");

  const loadReports = useCallback(async () => {
    try {
      setErrorMessage("");

      const {
        data: { user },
        error: userError,
      } = await supabase.auth.getUser();

      if (userError || !user) {
        throw new Error("Please log in to view your reports.");
      }

      const { data, error } = await supabase
        .from("civic_reports")
        .select(`
          id,
          description,
          latitude,
          longitude,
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

      const rows = data || [];

      const result: Report[] = await Promise.all(
        rows.map(async (report: any) => {
          const imageRows = [
            ...(report.civic_report_images || []),
          ].sort(
            (a: any, b: any) => a.sort_order - b.sort_order
          );

          const images: ReportImage[] = await Promise.all(
            imageRows.map(async (image: any) => {
              const { data: signed, error: signedError } =
                await supabase.storage
                  .from(BUCKET)
                  .createSignedUrl(image.image_path, 3600);

              return {
                id: image.id,
                image_path: image.image_path,
                sort_order: image.sort_order,
                imageUrl: signedError ? null : signed.signedUrl,
              };
            })
          );

          return {
            id: report.id,
            description: report.description,
            latitude: report.latitude,
            longitude: report.longitude,
            category: report.category,
            severity: report.severity,
            status: report.status,
            created_at: report.created_at,
            images,
          };
        })
      );

      setReports(result);
    } catch (error) {
      console.error("Loading reports failed:", error);
      setErrorMessage(
        error instanceof Error
          ? error.message
          : "Could not load your reports."
      );
    }
  }, []);

  useEffect(() => {
    const initialise = async () => {
      await loadReports();
      setLoading(false);
    };

    void initialise();
  }, [loadReports]);

  const refresh = async () => {
    setRefreshing(true);
    await loadReports();
    setRefreshing(false);
  };

  const renderReport = ({ item }: { item: Report }) => (
    <View style={styles.card}>
      <View style={styles.cardHeader}>
        <Text style={styles.category}>
          {item.category || "Other"}
        </Text>
        <Text
          style={[
            styles.status,
            { color: statusColor(item.status) },
          ]}
        >
          {statusLabel(item.status)}
        </Text>
      </View>

      {item.images.length > 0 && (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={styles.imageScroll}
        >
          {item.images.map((image) =>
            image.imageUrl ? (
              <Image
                key={image.id}
                source={{ uri: image.imageUrl }}
                style={styles.reportImage}
                resizeMode="cover"
              />
            ) : null
          )}
        </ScrollView>
      )}

      <Text style={styles.photoCount}>
        {item.images.length} attached photo(s)
      </Text>

      <Text style={styles.description}>
        {item.description || "No description provided."}
      </Text>

      <Text style={styles.metadata}>
        Severity: {item.severity || "Not specified"}
      </Text>

      {item.latitude !== null && item.longitude !== null ? (
        <Text style={styles.metadata}>
          Location: {item.latitude.toFixed(5)},{" "}
          {item.longitude.toFixed(5)}
        </Text>
      ) : (
        <Text style={styles.metadata}>
          Location not attached
        </Text>
      )}

      <Text style={styles.date}>
        {new Date(item.created_at).toLocaleString()}
      </Text>

      <Text style={styles.reportId}>
        Report ID: {item.id}
      </Text>
    </View>
  );

  if (loading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" color={COLORS.primary} />
        <Text style={styles.loadingText}>
          Loading your reports...
        </Text>
      </View>
    );
  }

  return (
    <View style={styles.screen}>
      <View style={styles.headingContainer}>
        <Text style={styles.heading}>My Reports</Text>
        <Text style={styles.subtitle}>
          View the civic issues you have submitted.
        </Text>
      </View>

      {errorMessage ? (
        <Text style={styles.errorText}>{errorMessage}</Text>
      ) : null}

      <FlatList
        data={reports}
        keyExtractor={(item) => item.id}
        renderItem={renderReport}
        contentContainerStyle={styles.listContent}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={refresh}
            tintColor={COLORS.primary}
          />
        }
        ListEmptyComponent={
          <View style={styles.emptyContainer}>
            <Text style={styles.emptyTitle}>
              No reports yet
            </Text>
            <Text style={styles.emptyText}>
              Your submitted civic issues will appear here.
            </Text>
          </View>
        }
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  headingContainer: {
    paddingHorizontal: 20,
    paddingTop: 20,
    paddingBottom: 12,
  },
  heading: {
    fontSize: 26,
    fontWeight: "700",
    color: COLORS.text,
  },
  subtitle: {
    marginTop: 6,
    color: COLORS.muted,
  },
  listContent: {
    paddingHorizontal: 16,
    paddingBottom: 30,
    flexGrow: 1,
  },
  card: {
    backgroundColor: COLORS.surface,
    borderRadius: 14,
    padding: 15,
    marginBottom: 14,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  cardHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 12,
  },
  category: {
    color: COLORS.text,
    fontSize: 16,
    fontWeight: "700",
    flex: 1,
  },
  status: {
    fontSize: 13,
    fontWeight: "700",
    marginLeft: 8,
  },
  imageScroll: {
    marginBottom: 8,
  },
  reportImage: {
    width: 190,
    height: 150,
    borderRadius: 10,
    marginRight: 10,
    backgroundColor: COLORS.border,
  },
  photoCount: {
    color: COLORS.muted,
    fontSize: 11,
    marginBottom: 10,
  },
  description: {
    color: COLORS.text,
    fontSize: 14,
    lineHeight: 21,
  },
  metadata: {
    color: COLORS.muted,
    fontSize: 12,
    marginTop: 8,
  },
  date: {
    color: COLORS.muted,
    fontSize: 12,
    marginTop: 12,
  },
  reportId: {
    color: COLORS.muted,
    fontSize: 10,
    marginTop: 5,
  },
  center: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    backgroundColor: COLORS.background,
  },
  loadingText: {
    marginTop: 12,
    color: COLORS.muted,
  },
  errorText: {
    color: COLORS.danger,
    paddingHorizontal: 20,
  },
  emptyContainer: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    padding: 30,
  },
  emptyTitle: {
    fontSize: 18,
    fontWeight: "700",
    color: COLORS.text,
  },
  emptyText: {
    textAlign: "center",
    marginTop: 8,
    color: COLORS.muted,
    lineHeight: 20,
  },
});
