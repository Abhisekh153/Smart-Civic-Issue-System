import React, { useEffect, useState, useCallback } from "react";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  Pressable,
  TextInput,
  Image,
  Alert,
  ActivityIndicator,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import * as ImagePicker from "expo-image-picker";
import * as Location from "expo-location";
import { COLORS as C } from "../../constants/theme";
import { AuthUser } from "../services/authService";
import {
  CategoryItem,
  SelectedPhoto,
  fetchCategories,
  submitComplaint,
  formatComplaintCode,
} from "../services/complaintService";

type Props = {
  user?: AuthUser | null;
  token?: string | null;
  onNavigate?: (screen: string) => void;
  onSubmitted?: () => void;
};

export default function ReportScreen({
  user,
  token,
  onNavigate,
  onSubmitted,
}: Props) {
  const [step, setStep] = useState(1);
  const [photo, setPhoto] = useState<SelectedPhoto | null>(null);
  const [description, setDescription] = useState("");
  const [address, setAddress] = useState("");
  const [categories, setCategories] = useState<CategoryItem[]>([]);
  const [categoriesLoading, setCategoriesLoading] = useState(true);
  const [categoriesError, setCategoriesError] = useState<string | null>(null);
  const [selectedCategoryId, setSelectedCategoryId] = useState<number | null>(
    null
  );

  const [coordinates, setCoordinates] = useState<{
    latitude: number;
    longitude: number;
  } | null>(null);
  const [manualLocationOpen, setManualLocationOpen] = useState(false);
  const [manualLat, setManualLat] = useState("");
  const [manualLng, setManualLng] = useState("");
  const [locationLoading, setLocationLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const loadCategories = useCallback(async () => {
    setCategoriesLoading(true);
    setCategoriesError(null);
    try {
      const list = await fetchCategories(token);
      setCategories(list);
    } catch (err: unknown) {
      const msg =
        err instanceof Error ? err.message : "Could not load categories.";
      setCategoriesError(msg);
    } finally {
      setCategoriesLoading(false);
    }
  }, [token]);

  useEffect(() => {
    loadCategories();
  }, [loadCategories]);

  async function choosePhoto(camera: boolean) {
    const permission = camera
      ? await ImagePicker.requestCameraPermissionsAsync()
      : await ImagePicker.requestMediaLibraryPermissionsAsync();

    if (!permission.granted) {
      Alert.alert("Permission required", "Please allow access to continue.");
      return;
    }

    const result = camera
      ? await ImagePicker.launchCameraAsync({ quality: 0.8 })
      : await ImagePicker.launchImageLibraryAsync({
          mediaTypes: ["images"],
          quality: 0.8,
        });

    if (!result.canceled && result.assets[0]) {
      const asset = result.assets[0];
      setPhoto({
        uri: asset.uri,
        mimeType: asset.mimeType ?? null,
        fileName: asset.fileName ?? null,
      });
    }
  }

  async function getLocation() {
    setLocationLoading(true);
    try {
      const permission = await Location.requestForegroundPermissionsAsync();

      if (!permission.granted) {
        setManualLocationOpen(true);
        Alert.alert(
          "Location permission",
          "GPS permission was denied. You can enter your address and optional coordinates manually below."
        );
        return;
      }

      const position = await Location.getCurrentPositionAsync({
        accuracy: Location.Accuracy.Balanced,
      });

      const lat = position.coords.latitude;
      const lng = position.coords.longitude;
      setCoordinates({ latitude: lat, longitude: lng });
      setManualLat(lat.toFixed(6));
      setManualLng(lng.toFixed(6));
    } catch {
      setManualLocationOpen(true);
      Alert.alert(
        "GPS unavailable",
        "Could not retrieve GPS coordinates. Please type the address/landmark and optionally enter coordinates manually."
      );
    } finally {
      setLocationLoading(false);
    }
  }

  function resolveCoordinates(): {
    latitude: number | null;
    longitude: number | null;
    valid: boolean;
  } {
    const latText = manualLat.trim();
    const lngText = manualLng.trim();

    if (!latText && !lngText) {
      return {
        latitude: coordinates?.latitude ?? null,
        longitude: coordinates?.longitude ?? null,
        valid: true,
      };
    }

    const parsedLat = Number(latText);
    const parsedLng = Number(lngText);
    if (
      !latText ||
      !lngText ||
      Number.isNaN(parsedLat) ||
      Number.isNaN(parsedLng) ||
      parsedLat < -90 ||
      parsedLat > 90 ||
      parsedLng < -180 ||
      parsedLng > 180
    ) {
      return { latitude: null, longitude: null, valid: false };
    }
    return { latitude: parsedLat, longitude: parsedLng, valid: true };
  }

  const selectedCategory =
    categories.find((c) => c.category_id === selectedCategoryId) || null;

  async function handleSubmit() {
    if (submitting) return;

    const userId = user?.user_id ?? (user?.id ? Number(user.id) : null);
    if (!userId) {
      Alert.alert("Session required", "Please log in again before submitting.");
      return;
    }

    if (!selectedCategoryId) {
      Alert.alert("Category required", "Please select an issue category.");
      return;
    }
    if (!description.trim()) {
      Alert.alert("Description required", "Please describe the issue.");
      return;
    }
    if (!address.trim()) {
      Alert.alert(
        "Address required",
        "Please enter an address or nearby landmark."
      );
      return;
    }

    const coordResult = resolveCoordinates();
    if (!coordResult.valid) {
      Alert.alert(
        "Invalid coordinates",
        "Enter valid numeric latitude (-90 to 90) and longitude (-180 to 180), or leave both blank."
      );
      return;
    }

    setSubmitting(true);
    try {
      const result = await submitComplaint(
        {
          userId,
          categoryId: selectedCategoryId,
          description,
          address,
          latitude: coordResult.latitude,
          longitude: coordResult.longitude,
          photo,
        },
        token
      );

      // Clear draft only after a successful response
      setStep(1);
      setPhoto(null);
      setDescription("");
      setAddress("");
      setSelectedCategoryId(null);
      setCoordinates(null);
      setManualLat("");
      setManualLng("");
      setManualLocationOpen(false);

      onSubmitted?.();

      const code = formatComplaintCode(result.complaint_id);
      Alert.alert(
        "Report submitted",
        `Your complaint has been logged with Reference ${code} (ID #${result.complaint_id}).`,
        [
          {
            text: "View My Reports",
            onPress: () => onNavigate?.("reports"),
          },
          { text: "OK" },
        ]
      );
    } catch (err: unknown) {
      const message =
        err instanceof Error
          ? err.message
          : "Could not submit your complaint. Your draft has been preserved.";
      Alert.alert("Submission failed", message);
    } finally {
      setSubmitting(false);
    }
  }

  function nextStep() {
    if (submitting) return;

    if (step === 1) {
      if (!selectedCategoryId) {
        Alert.alert("Select category", "Please choose a civic issue category.");
        return;
      }
      if (!description.trim()) {
        Alert.alert(
          "Describe the issue",
          "Please write a short description of what happened."
        );
        return;
      }
      if (!address.trim()) {
        Alert.alert(
          "Add address or landmark",
          "Please enter the address or a nearby landmark."
        );
        return;
      }
      const coordCheck = resolveCoordinates();
      if (!coordCheck.valid) {
        Alert.alert(
          "Invalid coordinates",
          "Please fix the manual latitude/longitude or clear both fields."
        );
        return;
      }
      setStep(2);
      return;
    }

    if (step === 2) {
      if (!selectedCategoryId) {
        Alert.alert("Select category", "Please choose an issue category.");
        return;
      }
      setStep(3);
      return;
    }

    handleSubmit();
  }

  const resolvedCoords = resolveCoordinates();

  return (
    <View style={s.page}>
      <View style={s.topbar}>
        <Pressable
          style={s.back}
          onPress={() => {
            if (step > 1) setStep(step - 1);
            else if (onNavigate) onNavigate("home");
          }}
        >
          <Ionicons name="chevron-back" size={23} color={C.text} />
        </Pressable>
        <Text style={s.topTitle}>Report an Issue</Text>
        <View style={{ width: 42 }} />
      </View>

      <View style={s.stepper}>
        {["Evidence", "AI review", "Submit"].map((label, index) => (
          <View key={label} style={s.stepItem}>
            <View style={[s.circle, step >= index + 1 && s.activeCircle]}>
              <Text style={[s.number, step >= index + 1 && s.activeNumber]}>
                {index + 1}
              </Text>
            </View>
            <Text style={[s.stepLabel, step >= index + 1 && s.activeLabel]}>
              {label}
            </Text>
          </View>
        ))}
      </View>

      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={s.content}
        keyboardShouldPersistTaps="handled"
      >
        {step === 1 && (
          <>
            <SectionHeading
              number="1"
              title="Add a photograph"
              subtitle="Optional — a clear photo helps us understand the issue."
            />

            <View style={s.upload}>
              {photo ? (
                <Image source={{ uri: photo.uri }} style={s.preview} />
              ) : (
                <>
                  <View style={s.uploadIcon}>
                    <Ionicons
                      name="camera-outline"
                      size={30}
                      color={C.primary}
                    />
                  </View>
                  <Text style={s.uploadTitle}>Add a photo</Text>
                  <Text style={s.hint}>
                    Take a new photo or choose from gallery
                  </Text>

                  <View style={s.photoActions}>
                    <Pressable
                      style={s.outlineButton}
                      onPress={() => choosePhoto(true)}
                    >
                      <Ionicons
                        name="camera-outline"
                        color={C.primary}
                        size={17}
                      />
                      <Text style={s.outlineText}>Camera</Text>
                    </Pressable>
                    <Pressable
                      style={s.outlineButton}
                      onPress={() => choosePhoto(false)}
                    >
                      <Ionicons
                        name="image-outline"
                        color={C.primary}
                        size={17}
                      />
                      <Text style={s.outlineText}>Gallery</Text>
                    </Pressable>
                  </View>
                </>
              )}
            </View>

            {photo && (
              <Pressable onPress={() => setPhoto(null)}>
                <Text style={s.remove}>Remove photo</Text>
              </Pressable>
            )}

            <SectionHeading
              number="2"
              title="Select issue category"
              subtitle="Required — choose the category that best fits this issue."
            />

            {categoriesLoading ? (
              <View style={s.statusBox}>
                <ActivityIndicator color={C.primary} />
                <Text style={s.hint}>Loading categories...</Text>
              </View>
            ) : categoriesError ? (
              <View style={s.statusBox}>
                <Text style={[s.hint, { color: C.danger }]}>
                  {categoriesError}
                </Text>
                <Pressable style={s.retryBtn} onPress={loadCategories}>
                  <Text style={s.outlineText}>Retry</Text>
                </Pressable>
              </View>
            ) : categories.length === 0 ? (
              <View style={s.statusBox}>
                <Text style={s.hint}>No categories available.</Text>
              </View>
            ) : (
              <View style={s.categoryWrap}>
                {categories.map((cat) => {
                  const active = selectedCategoryId === cat.category_id;
                  return (
                    <Pressable
                      key={cat.category_id}
                      style={[s.categoryChip, active && s.categoryChipActive]}
                      onPress={() => setSelectedCategoryId(cat.category_id)}
                    >
                      <Text
                        style={[
                          s.categoryChipText,
                          active && s.categoryChipTextActive,
                        ]}
                      >
                        {cat.category_name}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            )}

            <SectionHeading
              number="3"
              title="Describe what happened"
              subtitle="Use your own words — no technical details needed."
            />

            <TextInput
              value={description}
              onChangeText={setDescription}
              multiline
              textAlignVertical="top"
              placeholder="Tell us what happened, where it happened and why it is a concern..."
              placeholderTextColor="#9AA6A0"
              style={s.description}
            />

            <SectionHeading
              number="4"
              title="Add the location"
              subtitle="Enter an address or landmark and attach GPS or manual coordinates."
            />

            <Text style={s.label}>Address / Landmark *</Text>
            <TextInput
              value={address}
              onChangeText={setAddress}
              placeholder="e.g., Main Gate Road, Tezpur University"
              placeholderTextColor="#9AA6A0"
              style={s.addressInput}
            />

            <Pressable
              style={s.locationBox}
              onPress={getLocation}
              disabled={locationLoading}
            >
              {locationLoading ? (
                <ActivityIndicator color={C.primary} />
              ) : (
                <Ionicons name="location-outline" size={23} color={C.primary} />
              )}
              <View style={{ flex: 1 }}>
                <Text style={s.locationTitle}>
                  {coordinates
                    ? "GPS location captured"
                    : "Use my current GPS location"}
                </Text>
                <Text style={s.hint}>
                  {coordinates
                    ? `${coordinates.latitude.toFixed(5)}, ${coordinates.longitude.toFixed(5)}`
                    : "Tap to capture GPS coordinates automatically"}
                </Text>
              </View>
              <Ionicons name="chevron-forward" size={19} color={C.muted} />
            </Pressable>

            <Pressable
              style={s.manualToggle}
              onPress={() => setManualLocationOpen((prev) => !prev)}
            >
              <Text style={s.manualToggleText}>
                {manualLocationOpen
                  ? "Hide manual coordinates"
                  : "GPS unavailable? Enter coordinates manually"}
              </Text>
            </Pressable>

            {manualLocationOpen && (
              <View style={s.manualRow}>
                <View style={{ flex: 1 }}>
                  <Text style={s.smallLabel}>Latitude (optional)</Text>
                  <TextInput
                    value={manualLat}
                    onChangeText={setManualLat}
                    placeholder="26.7006"
                    placeholderTextColor="#9AA6A0"
                    keyboardType="numeric"
                    style={s.coordInput}
                  />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={s.smallLabel}>Longitude (optional)</Text>
                  <TextInput
                    value={manualLng}
                    onChangeText={setManualLng}
                    placeholder="92.8306"
                    placeholderTextColor="#9AA6A0"
                    keyboardType="numeric"
                    style={s.coordInput}
                  />
                </View>
              </View>
            )}
          </>
        )}

        {step === 2 && (
          <>
            <View style={s.aiBadge}>
              <Ionicons name="sparkles" size={17} color={C.primary} />
              <Text style={s.aiText}>AI-ASSISTED REVIEW</Text>
            </View>

            <Text style={s.reviewTitle}>Let's review your report</Text>
            <Text style={s.reviewSubtitle}>
              AI image analysis is pending — confirm your manual category and
              edit your description below.
            </Text>

            {photo && (
              <Image source={{ uri: photo.uri }} style={s.reviewImage} />
            )}

            <View style={s.card}>
              <Text style={s.cardLabel}>SELECTED CATEGORY</Text>
              <Text style={s.cardValue}>
                {selectedCategory?.category_name || "No category selected"}
              </Text>
              <View style={[s.categoryWrap, { marginTop: 12, marginBottom: 0 }]}>
                {categories.map((cat) => {
                  const active = selectedCategoryId === cat.category_id;
                  return (
                    <Pressable
                      key={cat.category_id}
                      style={[s.categoryChip, active && s.categoryChipActive]}
                      onPress={() => setSelectedCategoryId(cat.category_id)}
                    >
                      <Text
                        style={[
                          s.categoryChipText,
                          active && s.categoryChipTextActive,
                        ]}
                      >
                        {cat.category_name}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>

            <Text style={s.label}>Your description</Text>
            <TextInput
              value={description}
              onChangeText={setDescription}
              multiline
              textAlignVertical="top"
              style={[s.description, { minHeight: 145 }]}
            />

            <View style={s.notice}>
              <Ionicons
                name="information-circle-outline"
                size={20}
                color={C.primary}
              />
              <Text style={s.noticeText}>
                Using manual category selection while automated AI classification
                is pending.
              </Text>
            </View>
          </>
        )}

        {step === 3 && (
          <>
            <View style={s.doneIcon}>
              <Ionicons
                name="checkmark-circle-outline"
                size={38}
                color={C.primary}
              />
            </View>

            <Text style={s.reviewTitle}>Review before submitting</Text>
            <Text style={s.reviewSubtitle}>
              Check that the information below is correct.
            </Text>

            {photo && (
              <Image source={{ uri: photo.uri }} style={s.reviewImage} />
            )}

            <View style={s.card}>
              <Text style={s.cardLabel}>CATEGORY</Text>
              <Text style={s.cardValue}>
                {selectedCategory?.category_name || "Not selected"}
              </Text>
            </View>

            <View style={s.card}>
              <Text style={s.cardLabel}>DESCRIPTION</Text>
              <Text style={s.cardValue}>
                {description || "No description provided."}
              </Text>
            </View>

            <View style={s.card}>
              <Text style={s.cardLabel}>LOCATION</Text>
              <Text style={s.cardValue}>{address}</Text>
              <Text style={s.hint}>
                {resolvedCoords.latitude !== null &&
                resolvedCoords.longitude !== null
                  ? `Coordinates: ${resolvedCoords.latitude.toFixed(5)}, ${resolvedCoords.longitude.toFixed(5)}`
                  : "Coordinates: Not attached"}
              </Text>
            </View>

            <Pressable onPress={() => setStep(1)} disabled={submitting}>
              <Text style={s.editLink}>Edit report details</Text>
            </Pressable>
          </>
        )}
      </ScrollView>

      <View style={s.footer}>
        <Pressable
          style={[s.continueButton, submitting && { opacity: 0.7 }]}
          onPress={nextStep}
          disabled={submitting}
        >
          {submitting ? (
            <ActivityIndicator color={C.white} />
          ) : (
            <>
              <Text style={s.continueText}>
                {step === 1
                  ? "Continue to AI review"
                  : step === 2
                  ? "Review submission"
                  : "Submit Report"}
              </Text>
              <Ionicons name="arrow-forward" size={19} color={C.white} />
            </>
          )}
        </Pressable>
      </View>
    </View>
  );
}

function SectionHeading({
  number,
  title,
  subtitle,
}: {
  number: string;
  title: string;
  subtitle: string;
}) {
  return (
    <View style={s.sectionHeading}>
      <View style={s.numberBox}>
        <Text style={s.numberText}>{number}</Text>
      </View>
      <View style={{ flex: 1 }}>
        <Text style={s.sectionTitle}>{title}</Text>
        <Text style={s.hint}>{subtitle}</Text>
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  page: { flex: 1, backgroundColor: C.background },
  topbar: {
    height: 62,
    backgroundColor: C.white,
    borderBottomWidth: 1,
    borderBottomColor: C.border,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 15,
  },
  back: {
    width: 42,
    height: 42,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: C.border,
    alignItems: "center",
    justifyContent: "center",
  },
  topTitle: { fontWeight: "900", fontSize: 16, color: C.text },
  stepper: {
    height: 85,
    backgroundColor: C.white,
    flexDirection: "row",
    justifyContent: "space-around",
    alignItems: "center",
    borderBottomWidth: 1,
    borderBottomColor: C.border,
  },
  stepItem: { alignItems: "center", gap: 6, width: "30%" },
  circle: {
    width: 29,
    height: 29,
    borderRadius: 15,
    borderWidth: 1,
    borderColor: C.border,
    alignItems: "center",
    justifyContent: "center",
  },
  activeCircle: { backgroundColor: C.primary, borderColor: C.primary },
  number: { fontSize: 11, color: C.muted, fontWeight: "800" },
  activeNumber: { color: C.white },
  stepLabel: { fontSize: 10, color: C.muted },
  activeLabel: { color: C.primary, fontWeight: "900" },
  content: { padding: 20, paddingBottom: 25 },
  sectionHeading: {
    flexDirection: "row",
    gap: 13,
    alignItems: "flex-start",
    marginTop: 14,
    marginBottom: 14,
  },
  numberBox: {
    width: 31,
    height: 31,
    borderRadius: 10,
    backgroundColor: C.primaryLight,
    alignItems: "center",
    justifyContent: "center",
  },
  numberText: { color: C.primary, fontWeight: "900" },
  sectionTitle: { fontSize: 17, color: C.text },
  hint: { fontSize: 11, color: C.muted, marginTop: 5, lineHeight: 16 },
  upload: {
    minHeight: 220,
    borderWidth: 1,
    borderStyle: "dashed",
    borderColor: "#B9D2C7",
    backgroundColor: "#FBFDFC",
    borderRadius: 23,
    alignItems: "center",
    justifyContent: "center",
    padding: 18,
    overflow: "hidden",
    marginBottom: 8,
  },
  uploadIcon: {
    width: 64,
    height: 64,
    borderRadius: 20,
    backgroundColor: C.primaryLight,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 12,
  },
  uploadTitle: { fontSize: 14, color: C.text, fontWeight: "900" },
  photoActions: { flexDirection: "row", gap: 10, marginTop: 17 },
  outlineButton: {
    borderWidth: 1,
    borderColor: C.border,
    backgroundColor: C.white,
    borderRadius: 13,
    paddingHorizontal: 14,
    paddingVertical: 10,
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
  },
  outlineText: { color: C.primary, fontSize: 11, fontWeight: "800" },
  preview: { width: "100%", height: 210, borderRadius: 16 },
  remove: {
    color: C.danger,
    textAlign: "right",
    marginTop: 4,
    marginBottom: 8,
    fontWeight: "800",
  },
  statusBox: {
    backgroundColor: C.white,
    borderWidth: 1,
    borderColor: C.border,
    borderRadius: 16,
    padding: 16,
    alignItems: "center",
    gap: 8,
    marginBottom: 12,
  },
  retryBtn: {
    borderWidth: 1,
    borderColor: C.primary,
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 6,
  },
  categoryWrap: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    marginBottom: 14,
  },
  categoryChip: {
    backgroundColor: C.white,
    borderWidth: 1,
    borderColor: C.border,
    borderRadius: 14,
    paddingHorizontal: 13,
    paddingVertical: 10,
  },
  categoryChipActive: {
    backgroundColor: C.primary,
    borderColor: C.primary,
  },
  categoryChipText: {
    fontSize: 12,
    fontWeight: "700",
    color: C.text,
  },
  categoryChipTextActive: {
    color: C.white,
    fontWeight: "900",
  },
  description: {
    minHeight: 135,
    backgroundColor: C.white,
    borderRadius: 21,
    borderWidth: 1,
    borderColor: C.border,
    padding: 17,
    fontSize: 13,
    lineHeight: 22,
    color: C.text,
    marginBottom: 16,
  },
  addressInput: {
    backgroundColor: C.white,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: C.border,
    paddingHorizontal: 15,
    paddingVertical: 13,
    fontSize: 13,
    color: C.text,
    marginBottom: 12,
  },
  locationBox: {
    backgroundColor: C.white,
    borderWidth: 1,
    borderColor: C.border,
    borderRadius: 18,
    padding: 16,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  locationTitle: { fontSize: 13, fontWeight: "800", color: C.text },
  manualToggle: {
    alignSelf: "flex-start",
    marginTop: 10,
    marginBottom: 6,
  },
  manualToggleText: {
    color: C.primary,
    fontSize: 12,
    fontWeight: "800",
  },
  manualRow: {
    flexDirection: "row",
    gap: 10,
    marginTop: 6,
  },
  smallLabel: {
    fontSize: 11,
    color: C.muted,
    fontWeight: "700",
    marginBottom: 5,
  },
  coordInput: {
    backgroundColor: C.white,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: C.border,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 13,
    color: C.text,
  },
  footer: {
    padding: 15,
    paddingBottom: 18,
    backgroundColor: C.white,
    borderTopWidth: 1,
    borderTopColor: C.border,
  },
  continueButton: {
    height: 55,
    backgroundColor: C.primary,
    borderRadius: 16,
    alignItems: "center",
    justifyContent: "center",
    flexDirection: "row",
    gap: 10,
  },
  continueText: { color: C.white, fontSize: 14, fontWeight: "900" },
  aiBadge: {
    alignSelf: "flex-start",
    backgroundColor: C.primaryLight,
    borderRadius: 20,
    paddingHorizontal: 12,
    paddingVertical: 8,
    flexDirection: "row",
    gap: 7,
    alignItems: "center",
  },
  aiText: {
    fontSize: 10,
    color: C.primary,
    fontWeight: "900",
    letterSpacing: 1,
  },
  reviewTitle: {
    fontSize: 25,
    fontWeight: "700",
    color: C.text,
    marginTop: 18,
  },
  reviewSubtitle: {
    fontSize: 13,
    lineHeight: 20,
    color: C.muted,
    marginTop: 8,
    marginBottom: 18,
  },
  reviewImage: {
    width: "100%",
    height: 190,
    borderRadius: 18,
    marginBottom: 15,
  },
  card: {
    backgroundColor: C.white,
    borderWidth: 1,
    borderColor: C.border,
    borderRadius: 17,
    padding: 16,
    marginBottom: 13,
  },
  cardLabel: {
    fontSize: 10,
    color: C.primary,
    fontWeight: "900",
    letterSpacing: 1,
  },
  cardValue: {
    fontSize: 14,
    color: C.text,
    fontWeight: "700",
    marginTop: 8,
    lineHeight: 21,
  },
  label: { fontSize: 13, color: C.text, fontWeight: "900", marginBottom: 9 },
  notice: {
    backgroundColor: C.primaryLight,
    padding: 14,
    borderRadius: 15,
    flexDirection: "row",
    gap: 10,
    alignItems: "center",
  },
  noticeText: { flex: 1, fontSize: 11, color: C.primary, lineHeight: 17 },
  doneIcon: {
    width: 75,
    height: 75,
    borderRadius: 24,
    backgroundColor: C.primaryLight,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 12,
  },
  editLink: { color: C.primary, fontWeight: "900", marginTop: 7 },
});
