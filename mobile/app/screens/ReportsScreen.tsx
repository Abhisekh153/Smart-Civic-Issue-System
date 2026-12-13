import React, { useCallback, useEffect, useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  Pressable,
  ActivityIndicator,
  RefreshControl,
  Modal,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { COLORS as C } from "../../constants/theme";
import { AuthUser } from "../services/authService";
import {
  ComplaintItem,
  TrackComplaintResult,
  fetchUserComplaints,
  trackComplaint,
  formatComplaintCode,
  formatComplaintDate,
  getStatusStyle,
} from "../services/complaintService";

type Props = {
  user?: AuthUser | null;
  token?: string | null;
  refreshTrigger?: number;
};

type FilterKey = "all" | "active" | "resolved";

export default function ReportsScreen({
  user,
  token,
  refreshTrigger = 0,
}: Props) {
  const [complaints, setComplaints] = useState<ComplaintItem[]>([]);
  const [filter, setFilter] = useState<FilterKey>("all");
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [trackLoading, setTrackLoading] = useState(false);
  const [trackError, setTrackError] = useState<string | null>(null);
  const [trackData, setTrackData] = useState<TrackComplaintResult | null>(null);

  const userId = user?.user_id ?? (user?.id ? Number(user.id) : null);

  const loadReports = useCallback(
    async (isRefresh = false) => {
      if (!userId) {
        setComplaints([]);
        setLoading(false);
        return;
      }
      if (isRefresh) setRefreshing(true);
      else setLoading(true);
      setError(null);
      try {
        const list = await fetchUserComplaints(userId, token);
        setComplaints(list);
      } catch (err: unknown) {
        const msg =
          err instanceof Error ? err.message : "Could not load reports.";
        setError(msg);
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [userId, token]
  );

  useEffect(() => {
    loadReports(false);
  }, [loadReports, refreshTrigger]);

  const openTrackModal = useCallback(
    async (complaintId: number) => {
      setSelectedId(complaintId);
      setTrackLoading(true);
      setTrackError(null);
      setTrackData(null);
      try {
        const result = await trackComplaint(complaintId, token);
        setTrackData(result);
      } catch (err: unknown) {
        const msg =
          err instanceof Error
            ? err.message
            : "Could not load tracking details.";
        setTrackError(msg);
      } finally {
        setTrackLoading(false);
      }
    },
    [token]
  );

  const filtered = complaints.filter((item) => {
    if (filter === "active") return item.status !== "Resolved";
    if (filter === "resolved") return item.status === "Resolved";
    return true;
  });

  return (
    <View style={{ flex: 1, backgroundColor: C.background }}>
      <ScrollView
        style={s.page}
        contentContainerStyle={s.content}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => loadReports(true)}
            tintColor={C.primary}
          />
        }
      >
        <View style={s.headerRow}>
          <View style={{ flex: 1 }}>
            <Text style={s.eyebrow}>YOUR CONTRIBUTION</Text>
            <Text style={s.heading}>My Reports</Text>
          </View>
          <Pressable
            style={s.refreshBtn}
            onPress={() => loadReports(true)}
            disabled={loading || refreshing}
          >
            <Ionicons name="refresh-outline" size={20} color={C.primary} />
          </Pressable>
        </View>
        <Text style={s.subtitle}>
          Follow the progress of issues you've reported.
        </Text>

        <View style={s.filters}>
          <Pressable onPress={() => setFilter("all")}>
            <Text style={filter === "all" ? s.activeFilter : s.filter}>
              All reports ({complaints.length})
            </Text>
          </Pressable>
          <Pressable onPress={() => setFilter("active")}>
            <Text style={filter === "active" ? s.activeFilter : s.filter}>
              Active
            </Text>
          </Pressable>
          <Pressable onPress={() => setFilter("resolved")}>
            <Text style={filter === "resolved" ? s.activeFilter : s.filter}>
              Resolved
            </Text>
          </Pressable>
        </View>

        {loading ? (
          <View style={s.stateBox}>
            <ActivityIndicator size="large" color={C.primary} />
            <Text style={s.stateText}>Loading your reports...</Text>
          </View>
        ) : error ? (
          <View style={s.stateBox}>
            <Ionicons
              name="alert-circle-outline"
              size={30}
              color={C.danger}
            />
            <Text style={[s.stateText, { color: C.danger }]}>{error}</Text>
            <Pressable style={s.retryBtn} onPress={() => loadReports(false)}>
              <Text style={s.retryText}>Retry</Text>
            </Pressable>
          </View>
        ) : filtered.length === 0 ? (
          <View style={s.stateBox}>
            <Ionicons name="document-text-outline" size={30} color={C.muted} />
            <Text style={s.stateText}>
              {complaints.length === 0
                ? "You haven't submitted any civic reports yet."
                : "No reports match this filter."}
            </Text>
          </View>
        ) : (
          filtered.map((report) => {
            const st = getStatusStyle(report.status);
            return (
              <Pressable
                key={report.complaint_id}
                style={s.card}
                onPress={() => openTrackModal(report.complaint_id)}
              >
                <View style={s.thumb}>
                  <Ionicons name={st.icon} size={25} color={C.primary} />
                </View>

                <View style={{ flex: 1 }}>
                  <Text style={s.title} numberOfLines={2}>
                    {report.description}
                  </Text>
                  <Text style={s.id}>
                    {formatComplaintCode(report.complaint_id)} •{" "}
                    {report.category_name}
                  </Text>
                  <Text style={s.date}>
                    {formatComplaintDate(report.created_at)}
                  </Text>

                  <View style={[s.status, { backgroundColor: st.bg }]}>
                    <Text
                      style={{
                        color: st.color,
                        fontSize: 10,
                        fontWeight: "900",
                      }}
                    >
                      {report.status}
                    </Text>
                  </View>
                </View>

                <Ionicons name="chevron-forward" size={19} color={C.text} />
              </Pressable>
            );
          })
        )}
      </ScrollView>

      <Modal
        visible={selectedId !== null}
        animationType="slide"
        transparent
        onRequestClose={() => setSelectedId(null)}
      >
        <View style={s.modalBackdrop}>
          <View style={s.modalSheet}>
            <View style={s.modalHeader}>
              <Text style={s.modalTitle}>
                {selectedId ? formatComplaintCode(selectedId) : "Report Status"}
              </Text>
              <Pressable
                style={s.modalClose}
                onPress={() => setSelectedId(null)}
              >
                <Ionicons name="close" size={20} color={C.text} />
              </Pressable>
            </View>

            <ScrollView contentContainerStyle={{ paddingBottom: 24 }}>
              {trackLoading ? (
                <View style={s.stateBox}>
                  <ActivityIndicator size="large" color={C.primary} />
                  <Text style={s.stateText}>Loading timeline...</Text>
                </View>
              ) : trackError ? (
                <View style={s.stateBox}>
                  <Text style={[s.stateText, { color: C.danger }]}>
                    {trackError}
                  </Text>
                  {selectedId !== null && (
                    <Pressable
                      style={s.retryBtn}
                      onPress={() => openTrackModal(selectedId)}
                    >
                      <Text style={s.retryText}>Retry</Text>
                    </Pressable>
                  )}
                </View>
              ) : trackData ? (
                <>
                  <View style={s.summaryCard}>
                    <View style={s.summaryTop}>
                      <Text style={s.summaryCat}>
                        {trackData.complaint.category_name}
                      </Text>
                      <View
                        style={[
                          s.status,
                          {
                            marginTop: 0,
                            backgroundColor: getStatusStyle(
                              trackData.complaint.status
                            ).bg,
                          },
                        ]}
                      >
                        <Text
                          style={{
                            color: getStatusStyle(trackData.complaint.status)
                              .color,
                            fontSize: 10,
                            fontWeight: "900",
                          }}
                        >
                          {trackData.complaint.status}
                        </Text>
                      </View>
                    </View>

                    <Text style={s.summaryDesc}>
                      {trackData.complaint.description}
                    </Text>

                    <Text style={s.summaryMeta}>
                      Location: {trackData.complaint.address}
                    </Text>
                    <Text style={s.summaryMeta}>
                      Submitted:{" "}
                      {formatComplaintDate(trackData.complaint.created_at)}
                    </Text>
                    {trackData.complaint.updated_at ? (
                      <Text style={s.summaryMeta}>
                        Last Updated:{" "}
                        {formatComplaintDate(trackData.complaint.updated_at)}
                      </Text>
                    ) : null}
                  </View>

                  <Text style={s.timelineHeading}>Resolution Timeline</Text>
                  {trackData.timeline.length === 0 ? (
                    <Text style={s.stateText}>No updates logged yet.</Text>
                  ) : (
                    [...trackData.timeline].reverse().map((ev, idx) => (
                      <View key={`${ev.updated_at}-${idx}`} style={s.tlItem}>
                        <View
                          style={[
                            s.tlDot,
                            idx === 0 && { backgroundColor: C.primary },
                          ]}
                        />
                        <View style={{ flex: 1 }}>
                          <View style={s.tlRow}>
                            <Text style={s.tlStatus}>
                              {ev.old_status && ev.old_status !== "None"
                                ? `${ev.old_status} → ${ev.new_status}`
                                : ev.new_status}
                            </Text>
                            <Text style={s.tlDate}>
                              {formatComplaintDate(ev.updated_at)}
                            </Text>
                          </View>
                          <Text style={s.tlRemark}>
                            {ev.admin_remark || "Action logged by administration."}
                          </Text>
                        </View>
                      </View>
                    ))
                  )}
                </>
              ) : null}
            </ScrollView>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const s = StyleSheet.create({
  page: { flex: 1, backgroundColor: C.background },
  content: { padding: 20, paddingTop: 54, paddingBottom: 30 },
  headerRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  refreshBtn: {
    width: 42,
    height: 42,
    borderRadius: 14,
    backgroundColor: C.white,
    borderWidth: 1,
    borderColor: C.border,
    alignItems: "center",
    justifyContent: "center",
  },
  eyebrow: {
    fontSize: 10,
    color: C.primary,
    fontWeight: "900",
    letterSpacing: 1.6,
  },
  heading: { fontSize: 29, color: C.text, marginTop: 8 },
  subtitle: {
    fontSize: 13,
    color: C.muted,
    marginTop: 7,
    marginBottom: 22,
  },
  filters: { flexDirection: "row", gap: 10, marginBottom: 18 },
  activeFilter: {
    backgroundColor: C.primary,
    color: C.white,
    paddingHorizontal: 15,
    paddingVertical: 10,
    borderRadius: 20,
    overflow: "hidden",
    fontSize: 11,
    fontWeight: "900",
  },
  filter: {
    backgroundColor: C.white,
    color: C.muted,
    paddingHorizontal: 15,
    paddingVertical: 10,
    borderRadius: 20,
    overflow: "hidden",
    fontSize: 11,
    fontWeight: "700",
    borderWidth: 1,
    borderColor: C.border,
  },
  stateBox: {
    backgroundColor: C.white,
    borderWidth: 1,
    borderColor: C.border,
    borderRadius: 20,
    padding: 28,
    alignItems: "center",
    gap: 10,
  },
  stateText: {
    fontSize: 13,
    color: C.muted,
    textAlign: "center",
  },
  retryBtn: {
    marginTop: 4,
    borderWidth: 1,
    borderColor: C.primary,
    borderRadius: 12,
    paddingHorizontal: 16,
    paddingVertical: 8,
  },
  retryText: {
    color: C.primary,
    fontWeight: "800",
    fontSize: 12,
  },
  card: {
    backgroundColor: C.white,
    borderWidth: 1,
    borderColor: C.border,
    borderRadius: 20,
    padding: 13,
    marginBottom: 12,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  thumb: {
    width: 58,
    height: 62,
    borderRadius: 14,
    backgroundColor: C.primaryLight,
    alignItems: "center",
    justifyContent: "center",
  },
  title: { fontSize: 12, fontWeight: "900", color: C.text, lineHeight: 18 },
  id: { fontSize: 10, color: C.primary, marginTop: 5, fontWeight: "700" },
  date: { fontSize: 10, color: C.muted, marginTop: 4 },
  status: {
    alignSelf: "flex-start",
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 16,
    marginTop: 8,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.45)",
    justifyContent: "flex-end",
  },
  modalSheet: {
    backgroundColor: C.background,
    borderTopLeftRadius: 26,
    borderTopRightRadius: 26,
    padding: 20,
    maxHeight: "85%",
  },
  modalHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 14,
  },
  modalTitle: { fontSize: 18, fontWeight: "900", color: C.text },
  modalClose: {
    width: 36,
    height: 36,
    borderRadius: 12,
    backgroundColor: C.white,
    borderWidth: 1,
    borderColor: C.border,
    alignItems: "center",
    justifyContent: "center",
  },
  summaryCard: {
    backgroundColor: C.white,
    borderWidth: 1,
    borderColor: C.border,
    borderRadius: 18,
    padding: 16,
    marginBottom: 18,
  },
  summaryTop: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 10,
  },
  summaryCat: { fontSize: 14, fontWeight: "900", color: C.text },
  summaryDesc: {
    fontSize: 13,
    color: C.text,
    lineHeight: 20,
    marginBottom: 10,
  },
  summaryMeta: { fontSize: 11, color: C.muted, marginTop: 3 },
  timelineHeading: {
    fontSize: 14,
    fontWeight: "900",
    color: C.text,
    marginBottom: 12,
  },
  tlItem: {
    flexDirection: "row",
    gap: 12,
    backgroundColor: C.white,
    borderWidth: 1,
    borderColor: C.border,
    borderRadius: 16,
    padding: 14,
    marginBottom: 10,
  },
  tlDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: C.muted,
    marginTop: 5,
  },
  tlRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 8,
  },
  tlStatus: { fontSize: 13, fontWeight: "900", color: C.text },
  tlDate: { fontSize: 10, color: C.muted },
  tlRemark: {
    fontSize: 12,
    color: C.muted,
    marginTop: 6,
    lineHeight: 18,
  },
});
