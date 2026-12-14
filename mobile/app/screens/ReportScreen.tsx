
import React, { useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Image,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import * as ImagePicker from "expo-image-picker";
import * as Location from "expo-location";
import * as FileSystem from "expo-file-system/legacy";
import { supabase } from "../config/supabase";
import { COLORS } from "../../constants/theme";

const BUCKET = "civic-reports";
const MAX_IMAGES = 5;

const CATEGORIES = [
  "Road damage",
  "Garbage",
  "Water supply",
  "Streetlights",
  "Drainage",
  "Public safety",
  "Other",
];

const SEVERITIES = ["low", "medium", "high", "critical"] as const;
type Severity = (typeof SEVERITIES)[number];

type AIAnalysis = {
  category: string;
  severity: Severity;
  summary: string;
  suggestedDescription: string;
  recommendedAction: string;
  confidence: number;
};

export default function ReportScreen() {
  const [description, setDescription] = useState("");
  const [category, setCategory] = useState("Other");
  const [severity, setSeverity] = useState<Severity>("medium");
  const [images, setImages] = useState<ImagePicker.ImagePickerAsset[]>([]);
  const [location, setLocation] =
    useState<Location.LocationObject | null>(null);

  const [loading, setLoading] = useState(false);
  const [analyzing, setAnalyzing] = useState(false);
  const [locationLoading, setLocationLoading] = useState(false);
  const [analysis, setAnalysis] = useState<AIAnalysis | null>(null);

  const addImages = (newImages: ImagePicker.ImagePickerAsset[]) => {
    setImages((current) => {
      const remaining = MAX_IMAGES - current.length;

      if (remaining <= 0) {
        Alert.alert("Photo limit reached", `You can attach up to ${MAX_IMAGES} photos.`);
        return current;
      }

      const uniqueImages = newImages.filter(
        (candidate) =>
          !current.some((existing) => existing.uri === candidate.uri),
      );

      const accepted = uniqueImages.slice(0, remaining);

      if (accepted.length < uniqueImages.length) {
        Alert.alert("Photo limit", `Only ${remaining} more photo(s) can be added.`);
      }

      return [...current, ...accepted];
    });

    setAnalysis(null);
  };

  const chooseImages = async () => {
    try {
      const permission =
        await ImagePicker.requestMediaLibraryPermissionsAsync();

      if (!permission.granted) {
        Alert.alert(
          "Permission required",
          "Please allow photo library access to attach evidence.",
        );
        return;
      }

      const remaining = MAX_IMAGES - images.length;

      if (remaining <= 0) {
        Alert.alert("Photo limit reached", `You can attach up to ${MAX_IMAGES} photos.`);
        return;
      }

      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ["images"],
        allowsMultipleSelection: true,
        selectionLimit: remaining,
        quality: 0.8,
      });

      if (!result.canceled) addImages(result.assets);
    } catch (error) {
      console.error("Gallery error:", error);
      Alert.alert("Error", "Could not open your photo gallery.");
    }
  };

  const takePhoto = async () => {
    try {
      if (images.length >= MAX_IMAGES) {
        Alert.alert("Photo limit reached", `You can attach up to ${MAX_IMAGES} photos.`);
        return;
      }

      const permission =
        await ImagePicker.requestCameraPermissionsAsync();

      if (!permission.granted) {
        Alert.alert(
          "Permission required",
          "Please allow camera access to capture evidence.",
        );
        return;
      }

      const result = await ImagePicker.launchCameraAsync({
        allowsEditing: true,
        quality: 0.8,
      });

      if (!result.canceled && result.assets.length > 0) {
        addImages(result.assets);
      }
    } catch (error) {
      console.error("Camera error:", error);
      Alert.alert("Error", "Could not open the camera.");
    }
  };

  const removeImage = (uri: string) => {
    setImages((current) => current.filter((item) => item.uri !== uri));
    setAnalysis(null);
  };

  const captureLocation = async () => {
    try {
      setLocationLoading(true);

      const permission =
        await Location.requestForegroundPermissionsAsync();

      if (!permission.granted) {
        Alert.alert(
          "Location permission required",
          "Allow location access to attach the issue's location.",
        );
        return;
      }

      const current = await Location.getCurrentPositionAsync({
        accuracy: Location.Accuracy.High,
      });

      setLocation(current);
    } catch (error) {
      console.error("Location error:", error);
      Alert.alert(
        "Location unavailable",
        "Could not retrieve your current location. Please try again.",
      );
    } finally {
      setLocationLoading(false);
    }
  };

  // Uploads an image temporarily so the Edge Function can access it.

const uploadTemporaryImage = async (
  image: ImagePicker.ImagePickerAsset,
  userId: string,
  folder: string,
  index: number,
): Promise<string> => {
  try {
    console.log(`Reading photo ${index + 1}:`, image.uri);

    // Read the selected image as Base64.
    const base64 = await FileSystem.readAsStringAsync(image.uri, {
      encoding: FileSystem.EncodingType.Base64,
    });

    if (!base64) {
      throw new Error("Selected image is empty.");
    }

    // Convert Base64 into binary bytes.
    const binary = atob(base64);
    const bytes = new Uint8Array(binary.length);

    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }

    // Create a clean ArrayBuffer.
    const arrayBuffer = new ArrayBuffer(bytes.length);
    new Uint8Array(arrayBuffer).set(bytes);

    // Determine image format.
    const mimeType = (
      image.mimeType || "image/jpeg"
    ).split(";")[0].toLowerCase();

    let extension = "jpg";

    if (mimeType === "image/png") {
      extension = "png";
    } else if (mimeType === "image/webp") {
      extension = "webp";
    } else if (mimeType !== "image/jpeg") {
      throw new Error(`Unsupported image format: ${mimeType}`);
    }

    // Generate storage path.
    const path =
      `${userId}/${folder}/${Date.now()}-${index}.${extension}`;

    // Upload directly using ArrayBuffer (no Blob).
    const { error } = await supabase.storage
      .from(BUCKET)
      .upload(path, arrayBuffer, {
        contentType: mimeType,
        upsert: false,
      });

    if (error) {
      throw new Error(`Storage upload failed: ${error.message}`);
    }

    console.log(`Photo ${index + 1} uploaded successfully:`, path);

    return path;
  } catch (error) {
    console.error(`Photo ${index + 1} error:`, error);

    throw new Error(
      `Could not upload/read photo ${index + 1}: ${
        error instanceof Error ? error.message : "Unknown error"
      }`,
    );
  }
};



  // Sends the description and every selected image to Gemini.
  const analyseReport = async () => {
    if (!description.trim() && images.length === 0) {
      Alert.alert(
        "Evidence required",
        "Add a description or at least one photograph before requesting AI analysis.",
      );
      return;
    }

    setAnalyzing(true);
    setAnalysis(null);

    const temporaryPaths: string[] = [];

    try {
      const {
        data: { user },
        error: userError,
      } = await supabase.auth.getUser();

      if (userError || !user) {
        throw new Error("Please sign in again before analysing your report.");
      }

      const folder = `analysis-${Date.now()}`;

      for (let index = 0; index < images.length; index++) {
        const path = await uploadTemporaryImage(
          images[index],
          user.id,
          folder,
          index,
        );

        temporaryPaths.push(path);
      }

      
const { data, error } = await supabase.functions.invoke(
  "analyze_report",
  {
    body: {
      description: description.trim(),
      imagePaths: temporaryPaths,
    },
  },
);

console.log("AI ANALYSIS RESPONSE:", data);
console.log("AI ANALYSIS ERROR:", error);

if (error) {
  console.error("AI FUNCTION ERROR DETAILS:", {
    message: error.message,
    name: error.name,
    context: error.context,
  });

  throw new Error(
    error.message || "Could not connect to the AI analysis service.",
  );
}

if (!data?.success) {
  throw new Error(
    data?.error || "AI analysis failed. Please try again.",
  );
}


      if (error) {
        console.error("AI function error:", error);
        throw new Error(
          "Could not connect to the AI analysis service. Please try again.",
        );
      }

      if (data?.error) {
        throw new Error(data.error);
      }

      if (!data?.analysis) {
        throw new Error("The AI service returned an empty result.");
      }

      const result = data.analysis as AIAnalysis;

      setAnalysis(result);

      Alert.alert(
        "Analysis complete",
        "Review the AI suggestions below before submitting your report.",
      );
    } catch (error) {
      console.error("AI analysis error:", error);

      Alert.alert(
        "Analysis unavailable",
        error instanceof Error
          ? error.message
          : "Could not analyse this report. You can still submit it manually.",
      );
    } finally {
      if (temporaryPaths.length > 0) {
        const { error } = await supabase.storage
          .from(BUCKET)
          .remove(temporaryPaths);

        if (error) {
          console.warn("Temporary image cleanup failed:", error);
        }
      }

      setAnalyzing(false);
    }
  };

  const applySuggestions = () => {
    if (!analysis) return;

    if (analysis.suggestedDescription) {
      setDescription(analysis.suggestedDescription);
    }

    if (CATEGORIES.includes(analysis.category)) {
      setCategory(analysis.category);
    }

    if (SEVERITIES.includes(analysis.severity)) {
      setSeverity(analysis.severity);
    }

    Alert.alert(
      "Suggestions applied",
      "You can still edit the description, category and severity before submitting.",
    );
  };

  const resetForm = () => {
    setDescription("");
    setCategory("Other");
    setSeverity("medium");
    setImages([]);
    setLocation(null);
    setAnalysis(null);
  };

  
const submitReport = async () => {
  if (loading || analyzing) return;

  if (!description.trim() && images.length === 0) {
    Alert.alert(
      "Report details required",
      "Please enter a description or attach at least one image.",
    );
    return;
  }

  if (description.trim().length > 2000) {
    Alert.alert(
      "Description too long",
      "Please keep the description under 2000 characters.",
    );
    return;
  }

  setLoading(true);

  const uploadedPaths: string[] = [];
  let reportId: string | null = null;

  try {
    const {
      data: { user },
      error: userError,
    } = await supabase.auth.getUser();

    if (userError || !user) {
      throw new Error("Please log in again before submitting.");
    }

    // 1. Create the report record.
    const { data: report, error: reportError } = await supabase
      .from("civic_reports")
      .insert({
        user_id: user.id,
        description: description.trim() || null,
        image_path: images.length > 0 ? "pending" : null,
        latitude: location?.coords.latitude ?? null,
        longitude: location?.coords.longitude ?? null,
        category,
        severity,
        status: "submitted",
      })
      .select("id")
      .single();

    if (reportError) throw reportError;

    reportId = report.id;

    console.log("Report created:", reportId);

    // 2. Upload all selected images.
    const imageRows: {
      report_id: string;
      user_id: string;
      image_path: string;
      sort_order: number;
    }[] = [];

    for (let index = 0; index < images.length; index++) {
      const image = images[index];

      const base64 = await FileSystem.readAsStringAsync(image.uri, {
        encoding: FileSystem.EncodingType.Base64,
      });

      if (!base64) {
        throw new Error(`Photo ${index + 1} is empty.`);
      }

      const binary = atob(base64);
      const bytes = new Uint8Array(binary.length);

      for (let i = 0; i < binary.length; i++) {
        bytes[i] = binary.charCodeAt(i);
      }

      const mimeType = (image.mimeType || "image/jpeg")
        .split(";")[0]
        .trim()
        .toLowerCase();

      const extension =
        mimeType === "image/png"
          ? "png"
          : mimeType === "image/webp"
            ? "webp"
            : mimeType === "image/jpeg"
              ? "jpg"
              : null;

      if (!extension) {
        throw new Error(
          `Photo ${index + 1} has an unsupported format.`,
        );
      }

      const arrayBuffer = new ArrayBuffer(bytes.length);
      new Uint8Array(arrayBuffer).set(bytes);

      const path =
        `${user.id}/${report.id}/${Date.now()}-${index}.${extension}`;

      const { error: uploadError } = await supabase.storage
        .from(BUCKET)
        .upload(path, arrayBuffer, {
          contentType: mimeType,
          upsert: false,
        });

      if (uploadError) throw uploadError;

      uploadedPaths.push(path);

      imageRows.push({
        report_id: report.id,
        user_id: user.id,
        image_path: path,
        sort_order: index,
      });

      console.log(`Permanent photo ${index + 1} uploaded:`, path);
    }

    // 3. Link uploaded images to the report.
    if (imageRows.length > 0) {
      const { error: imageInsertError } = await supabase
        .from("civic_report_images")
        .insert(imageRows);

      if (imageInsertError) throw imageInsertError;

      // Keep the first image in the legacy image_path column.
      const { error: updateError } = await supabase
        .from("civic_reports")
        .update({ image_path: uploadedPaths[0] })
        .eq("id", report.id)
        .eq("user_id", user.id);

      if (updateError) throw updateError;
    }

    console.log("Report submission completed:", report.id);

    Alert.alert(
      "Report submitted successfully",
      `Your report has been saved with ${images.length} photo(s). You can view it under My Reports.`,
      [
        {
          text: "OK",
          onPress: resetForm,
        },
      ],
    );
  } catch (error) {
    console.error("Report submission error:", error);

    // Remove uploaded storage objects if submission failed.
    if (uploadedPaths.length > 0) {
      const { error: cleanupError } = await supabase.storage
        .from(BUCKET)
        .remove(uploadedPaths);

      if (cleanupError) {
        console.error("Image cleanup failed:", cleanupError);
      }
    }

    // Delete the incomplete report. Its image rows are cascade-deleted.
    if (reportId) {
      const { error: deleteError } = await supabase
        .from("civic_reports")
        .delete()
        .eq("id", reportId);

      if (deleteError) {
        console.error("Incomplete report cleanup failed:", deleteError);
      }
    }

    Alert.alert(
      "Submission failed",
      error instanceof Error
        ? error.message
        : "Something went wrong while submitting your report.",
    );
  } finally {
    setLoading(false);
  }
};


  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={styles.container}
      keyboardShouldPersistTaps="handled"
    >
      <Text style={styles.heading}>Report an Issue</Text>

      <Text style={styles.subtitle}>
        Show us the problem from different angles to help us understand the damage.
      </Text>

      <Text style={styles.label}>Evidence photos</Text>

      <Text style={styles.helper}>
        Add up to {MAX_IMAGES} photos. Include an overall view and close-ups of the damage.
      </Text>

      <View style={styles.imageActions}>
        <TouchableOpacity
          style={styles.secondaryButton}
          onPress={takePhoto}
          disabled={loading || analyzing || images.length >= MAX_IMAGES}
        >
          <Text style={styles.secondaryButtonText}>Take Photo</Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={styles.secondaryButton}
          onPress={chooseImages}
          disabled={loading || analyzing || images.length >= MAX_IMAGES}
        >
          <Text style={styles.secondaryButtonText}>Choose Photos</Text>
        </TouchableOpacity>
      </View>

      <Text style={styles.photoCount}>
        {images.length} / {MAX_IMAGES} photos selected
      </Text>

      {images.length > 0 && (
        <View style={styles.imageGrid}>
          {images.map((item, index) => (
            <View key={item.uri} style={styles.imageItem}>
              <Image source={{ uri: item.uri }} style={styles.thumbnail} />

              <View style={styles.imageNumber}>
                <Text style={styles.imageNumberText}>{index + 1}</Text>
              </View>

              <TouchableOpacity
                style={styles.removeButton}
                onPress={() => removeImage(item.uri)}
                disabled={loading || analyzing}
              >
                <Text style={styles.removeButtonText}>×</Text>
              </TouchableOpacity>
            </View>
          ))}
        </View>
      )}

      <Text style={styles.label}>Issue description</Text>

      <TextInput
        style={styles.textArea}
        placeholder="Describe the problem and where you noticed it..."
        placeholderTextColor={COLORS.muted}
        value={description}
        onChangeText={(value) => {
          setDescription(value);
          setAnalysis(null);
        }}
        multiline
        maxLength={2000}
        textAlignVertical="top"
        editable={!loading && !analyzing}
      />

      <Text style={styles.counter}>{description.length}/2000</Text>

      <TouchableOpacity
        style={[
          styles.aiButton,
          analyzing && styles.disabledButton,
        ]}
        onPress={analyseReport}
        disabled={loading || analyzing}
      >
        {analyzing ? (
          <View style={styles.loadingRow}>
            <ActivityIndicator color={COLORS.white} />
            <Text style={styles.aiButtonText}>  Analysing evidence...</Text>
          </View>
        ) : (
          <Text style={styles.aiButtonText}>✦ Analyse with AI</Text>
        )}
      </TouchableOpacity>

      <Text style={styles.aiHint}>
        AI will examine your description and all selected photographs together.
        You can review its suggestions before submitting.
      </Text>

      {analysis && (
        <View style={styles.analysisCard}>
          <Text style={styles.analysisHeading}>AI Analysis Result</Text>

          <Text style={styles.analysisLabel}>Summary</Text>
          <Text style={styles.analysisText}>{analysis.summary}</Text>

          <Text style={styles.analysisLabel}>Suggested action</Text>
          <Text style={styles.analysisText}>
            {analysis.recommendedAction}
          </Text>

          <View style={styles.analysisMeta}>
            <Text style={styles.analysisMetaText}>
              Confidence: {analysis.confidence}
            </Text>
          </View>

          <TouchableOpacity
            style={styles.applyButton}
            onPress={applySuggestions}
            disabled={loading}
          >
            <Text style={styles.applyButtonText}>Apply AI Suggestions</Text>
          </TouchableOpacity>
        </View>
      )}

      <Text style={styles.label}>Issue category</Text>

      <View style={styles.chipContainer}>
        {CATEGORIES.map((item) => (
          <TouchableOpacity
            key={item}
            style={[
              styles.chip,
              category === item && styles.selectedChip,
            ]}
            onPress={() => setCategory(item)}
            disabled={loading || analyzing}
          >
            <Text
              style={[
                styles.chipText,
                category === item && styles.selectedChipText,
              ]}
            >
              {item}
            </Text>
          </TouchableOpacity>
        ))}
      </View>

      <Text style={styles.label}>Severity</Text>

      <View style={styles.chipContainer}>
        {SEVERITIES.map((item) => (
          <TouchableOpacity
            key={item}
            style={[
              styles.chip,
              severity === item && styles.selectedChip,
            ]}
            onPress={() => setSeverity(item)}
            disabled={loading || analyzing}
          >
            <Text
              style={[
                styles.chipText,
                severity === item && styles.selectedChipText,
              ]}
            >
              {item.charAt(0).toUpperCase() + item.slice(1)}
            </Text>
          </TouchableOpacity>
        ))}
      </View>

      <Text style={styles.label}>Issue location</Text>

      <TouchableOpacity
        style={styles.locationButton}
        onPress={captureLocation}
        disabled={locationLoading || loading || analyzing}
      >
        {locationLoading ? (
          <ActivityIndicator color={COLORS.primary} />
        ) : (
          <Text style={styles.locationButtonText}>
            {location ? "Update GPS Location" : "Capture Current Location"}
          </Text>
        )}
      </TouchableOpacity>

      {location && (
        <Text style={styles.locationInfo}>
          Latitude: {location.coords.latitude.toFixed(6)}{"\n"}
          Longitude: {location.coords.longitude.toFixed(6)}
        </Text>
      )}

      <TouchableOpacity
        style={[
          styles.submitButton,
          (loading || analyzing) && styles.disabledButton,
        ]}
        onPress={submitReport}
        disabled={loading || analyzing}
      >
        {loading ? (
          <View style={styles.loadingRow}>
            <ActivityIndicator color={COLORS.white} />
            <Text style={styles.submitButtonText}>  Submitting report...</Text>
          </View>
        ) : (
          <Text style={styles.submitButtonText}>Submit Report</Text>
        )}
      </TouchableOpacity>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  container: {
    padding: 20,
    paddingBottom: 40,
  },
  heading: {
    fontSize: 26,
    fontWeight: "700",
    color: COLORS.text,
  },
  subtitle: {
    color: COLORS.muted,
    marginTop: 6,
    marginBottom: 20,
    lineHeight: 21,
  },
  label: {
    fontSize: 15,
    fontWeight: "700",
    color: COLORS.text,
    marginTop: 20,
    marginBottom: 10,
  },
  helper: {
    color: COLORS.muted,
    fontSize: 13,
    lineHeight: 19,
    marginBottom: 12,
  },
  imageActions: {
    flexDirection: "row",
    gap: 10,
  },
  secondaryButton: {
    flex: 1,
    padding: 14,
    alignItems: "center",
    borderWidth: 1,
    borderColor: COLORS.primary,
    borderRadius: 10,
  },
  secondaryButtonText: {
    color: COLORS.primary,
    fontWeight: "600",
  },
  photoCount: {
    color: COLORS.muted,
    marginTop: 10,
    fontSize: 12,
  },
  imageGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 10,
    marginTop: 14,
  },
  imageItem: {
    width: "29%",
    aspectRatio: 1,
    position: "relative",
  },
  thumbnail: {
    width: "100%",
    height: "100%",
    borderRadius: 10,
    backgroundColor: COLORS.border,
  },
  imageNumber: {
    position: "absolute",
    left: 6,
    bottom: 6,
    backgroundColor: COLORS.primary,
    borderRadius: 12,
    width: 24,
    height: 24,
    justifyContent: "center",
    alignItems: "center",
  },
  imageNumberText: {
    color: COLORS.white,
    fontSize: 12,
    fontWeight: "700",
  },
  removeButton: {
    position: "absolute",
    top: 4,
    right: 4,
    backgroundColor: COLORS.danger,
    width: 25,
    height: 25,
    borderRadius: 13,
    justifyContent: "center",
    alignItems: "center",
  },
  removeButtonText: {
    color: COLORS.white,
    fontSize: 20,
    lineHeight: 23,
    fontWeight: "700",
  },
  textArea: {
    minHeight: 120,
    padding: 14,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 10,
    color: COLORS.text,
    backgroundColor: COLORS.surface,
  },
  counter: {
    textAlign: "right",
    color: COLORS.muted,
    marginTop: 5,
    fontSize: 12,
  },
  aiButton: {
    marginTop: 16,
    padding: 15,
    borderRadius: 10,
    alignItems: "center",
    backgroundColor: COLORS.primaryDark,
  },
  aiButtonText: {
    color: COLORS.white,
    fontWeight: "700",
    fontSize: 15,
  },
  aiHint: {
    color: COLORS.muted,
    fontSize: 12,
    lineHeight: 18,
    marginTop: 8,
  },
  analysisCard: {
    marginTop: 18,
    padding: 16,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 12,
    backgroundColor: COLORS.surface,
  },
  analysisHeading: {
    fontSize: 17,
    fontWeight: "700",
    color: COLORS.primary,
    marginBottom: 12,
  },
  analysisLabel: {
    color: COLORS.text,
    fontSize: 13,
    fontWeight: "700",
    marginTop: 10,
    marginBottom: 4,
  },
  analysisText: {
    color: COLORS.muted,
    fontSize: 14,
    lineHeight: 21,
  },
  analysisMeta: {
    marginTop: 14,
  },
  analysisMetaText: {
    color: COLORS.primary,
    fontSize: 12,
    fontWeight: "700",
    textTransform: "capitalize",
  },
  applyButton: {
    marginTop: 16,
    padding: 13,
    borderRadius: 9,
    backgroundColor: COLORS.primary,
    alignItems: "center",
  },
  applyButtonText: {
    color: COLORS.white,
    fontWeight: "700",
  },
  chipContainer: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 9,
  },
  chip: {
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.surface,
  },
  selectedChip: {
    backgroundColor: COLORS.primary,
    borderColor: COLORS.primary,
  },
  chipText: {
    color: COLORS.text,
    fontSize: 13,
  },
  selectedChipText: {
    color: COLORS.white,
    fontWeight: "700",
  },
  locationButton: {
    padding: 15,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: COLORS.primary,
    alignItems: "center",
  },
  locationButtonText: {
    color: COLORS.primary,
    fontWeight: "700",
  },
  locationInfo: {
    marginTop: 10,
    color: COLORS.success,
    lineHeight: 22,
  },
  submitButton: {
    marginTop: 28,
    padding: 17,
    borderRadius: 12,
    alignItems: "center",
    backgroundColor: COLORS.primary,
  },
  disabledButton: {
    opacity: 0.6,
  },
  loadingRow: {
    flexDirection: "row",
    alignItems: "center",
  },
  submitButtonText: {
    color: COLORS.white,
    fontSize: 16,
    fontWeight: "700",
  },
});
