from __future__ import annotations

import numpy as np
from PIL import Image
from skimage.feature import hog


PREPROCESSING_CONFIG = {
    "grayscale": "L",
    "resize": {"width": 128, "height": 320, "mode": "stretch", "resampling": "bicubic"},
    "pixel_range": [0.0, 1.0],
    "hog": {
        "orientations": 9,
        "pixels_per_cell": [8, 8],
        "cells_per_block": [2, 2],
        "block_norm": "L2-Hys",
    },
    "brightness_features": ["mean", "standard_deviation"],
}


def extract_features(image: Image.Image) -> np.ndarray:
    grayscale = image.convert("L").resize(
        (128, 320),
        resample=Image.Resampling.BICUBIC,
    )
    pixels = np.asarray(grayscale, dtype=np.float32) / 255.0
    hog_features = hog(
        pixels,
        orientations=9,
        pixels_per_cell=(8, 8),
        cells_per_block=(2, 2),
        block_norm="L2-Hys",
        feature_vector=True,
    )
    brightness_features = np.array(
        [pixels.mean(), pixels.std()],
        dtype=np.float32,
    )
    return np.concatenate((hog_features.astype(np.float32), brightness_features))
