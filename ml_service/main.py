from fastapi import FastAPI, HTTPException
from pydantic import BaseModel
from typing import List
import torch
from transformers import AutoTokenizer, AutoModelForSequenceClassification
import os

app = FastAPI(title="Indoor/Outdoor Classifier API")

# Define path to the model
# Assuming the script runs from backend/smart-tourism-backend/ml_service
MODEL_PATH = os.path.abspath(os.path.join(os.path.dirname(__file__), "indoor_outdoor_model_final"))

# Load model and tokenizer
tokenizer = None
model = None

try:
    print(f"Loading model from {MODEL_PATH}...")
    tokenizer = AutoTokenizer.from_pretrained(MODEL_PATH)
    model = AutoModelForSequenceClassification.from_pretrained(MODEL_PATH)
    model.eval()
    print("Model loaded successfully!")
except Exception as e:
    print(f"Error loading model: {e}")
    # Keep the server running; /predict will return 503 until the model is available.

class PredictRequest(BaseModel):
    reviews: List[str]

class PredictResponse(BaseModel):
    indoor: bool
    outdoor: bool
    confidence: float

@app.get("/")
def read_root():
    return {"status": "ok", "message": "Indoor/Outdoor Classifier API is running."}

@app.post("/predict", response_model=PredictResponse)
def predict(request: PredictRequest):
    if not request.reviews:
        return PredictResponse(indoor=False, outdoor=False, confidence=0.0)

    if tokenizer is None or model is None:
        raise HTTPException(status_code=503, detail="Model is not loaded on the server.")

    # Combine reviews into a single text block
    text = " ".join(request.reviews)
    
    try:
        inputs = tokenizer(
            text, 
            return_tensors="pt", 
            truncation=True, 
            max_length=512, 
            padding=True
        )
        
        with torch.no_grad():
            outputs = model(**inputs)
            logits = outputs.logits
            probabilities = torch.softmax(logits, dim=1)[0].tolist()
            
            # Assuming label 0 = Indoor, label 1 = Outdoor (Adjust if necessary based on your training labels)
            # Typically, predicting class with highest probability
            predicted_class_id = torch.argmax(logits, dim=1).item()
            
            # Let's say label 0 is Indoor, label 1 is Outdoor
            # Update this mapping if your model has different labels
            is_outdoor = (predicted_class_id == 1)
            is_indoor = (predicted_class_id == 0)
            
            confidence = probabilities[predicted_class_id]
            
            return PredictResponse(
                indoor=is_indoor,
                outdoor=is_outdoor,
                confidence=confidence
            )
            
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Prediction error: {str(e)}")

if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=8000)
