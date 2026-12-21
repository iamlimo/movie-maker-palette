import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, Save } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Progress } from '@/components/ui/progress';
import { useToast } from '@/hooks/use-toast';
import { supabase } from '@/integrations/supabase/client';
import ChunkedUpload from '@/components/admin/ChunkedUpload';
import BackblazeUrlInput from '@/components/admin/BackblazeUrlInput';
import CastCrewManager from '@/components/admin/CastCrewManager';
import NairaInput from '@/components/admin/NairaInput';
import CreatorSelect from '@/components/admin/CreatorSelect';
import RegionTerritorySelector from '@/components/admin/RegionTerritorySelector';

interface MovieFormData {
  title: string;
  description: string;
  genre_id: string;
  release_date: string;
  duration: string;
  language: string;
  rating: string;
  price: string;
  rental_expiry_duration: string;
  continents: string[];
  regions: string[];
  territories: string[];
}

interface MovieCastAssignment {
  cast_crew_id: string;
  role_type: string;
  character_name?: string;
  credit_order: number;
}

interface Genre {
  id: string;
  name: string;
}

interface CastCrew {
  id: string;
  name: string;
  role: string;
  photo_url?: string;
}

const AddMovieNew = () => {
  const [formData, setFormData] = useState<MovieFormData>({
    title: '',
    description: '',
    genre_id: '',
    release_date: '',
    duration: '',
    language: '',
    rating: '',
    price: '',
    rental_expiry_duration: '48',
    continents: ['Worldwide'],
    regions: ['Global'],
    territories: ['WW']
  });
  
  const [genres, setGenres] = useState<Genre[]>([]);
  const [selectedCastCrew, setSelectedCastCrew] = useState<CastCrew[]>([]);
  const [castAssignments, setCastAssignments] = useState<MovieCastAssignment[]>([]);
  const [thumbnailUrl, setThumbnailUrl] = useState<string>('');
  const [videoUrl, setVideoUrl] = useState<string>('');
  const [trailerUrl, setTrailerUrl] = useState<string>('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const [creatorProfileId, setCreatorProfileId] = useState<string>('');
  
  const navigate = useNavigate();
  const { toast } = useToast();

  useEffect(() => {
    fetchGenres();
  }, []);

  const fetchGenres = async () => {
    try {
      const { data, error } = await supabase
        .from('genres')
        .select('*')
        .order('name');

      if (error) throw error;
      setGenres(data || []);
    } catch (error) {
      console.error('Error fetching genres:', error);
      toast({
        title: "Error",
        description: "Failed to fetch genres",
        variant: "destructive",
      });
    }
  };

  const handleInputChange = (field: keyof MovieFormData, value: string) => {
    setFormData(prev => ({ ...prev, [field]: value }));
  };

  const handleCastCrewSelection = (castCrew: CastCrew[]) => {
    setSelectedCastCrew(castCrew);
    
    // Initialize assignments for new cast/crew members
    const newAssignments = castCrew.map(person => {
      const existing = castAssignments.find(a => a.cast_crew_id === person.id);
      return existing || {
        cast_crew_id: person.id,
        role_type: 'actor' as const,
        character_name: '',
        credit_order: castAssignments.length + 1
      };
    });
    
    setCastAssignments(newAssignments);
  };

  const updateCastAssignment = (castCrewId: string, updates: Partial<MovieCastAssignment>) => {
    setCastAssignments(prev => 
      prev.map(assignment => 
        assignment.cast_crew_id === castCrewId 
          ? { ...assignment, ...updates }
          : assignment
      )
    );
  };

  const saveCastAssignments = async (movieId: string) => {
    if (castAssignments.length === 0) return;

    try {
      const assignmentsToInsert = castAssignments.map(assignment => ({
        movie_id: movieId,
        cast_crew_id: assignment.cast_crew_id,
        role_type: assignment.role_type,
        character_name: assignment.character_name || null,
        credit_order: assignment.credit_order
      }));

      const { error } = await supabase
        .from('movie_cast')
        .insert(assignmentsToInsert);

      if (error) throw error;
    } catch (error) {
      console.error('Error saving cast assignments:', error);
      throw error;
    }
  };

  const validateForm = () => {
    const errors: string[] = [];
    
    if (!formData.title.trim()) errors.push("Title is required");
    if (!formData.price || parseFloat(formData.price) <= 0) errors.push("Valid price is required");
    if (!formData.description?.trim()) errors.push("Description is required");
    if (!formData.genre_id) errors.push("Genre is required");
    if (!thumbnailUrl) errors.push("Thumbnail is required");
    if (!videoUrl) errors.push("Video URL is required");
    if (!creatorProfileId) errors.push("Creator is required");
    if (formData.territories.length === 0) errors.push("At least one territory is required");
    
    return errors;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    
    const validationErrors = validateForm();
    if (validationErrors.length > 0) {
      toast({
        title: "Validation Error",
        description: validationErrors.join(", "),
        variant: "destructive",
      });
      return;
    }

    setIsSubmitting(true);

    try {
      const untypedSupabase = supabase as unknown as {
        from: (table: string) => any;
        rpc: (fn: string, args: Record<string, unknown>) => Promise<{ error: unknown }>;
      };

      const { data: { user } } = await supabase.auth.getUser();
      if (!user) throw new Error('User not authenticated');

      // Use migration-safe facade for movie insertion
      const { data: movie, error } = await untypedSupabase
        .from('movies')
        .insert([{
          title: formData.title,
          slug: formData.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''),
          description: formData.description || null,
          genre_id: formData.genre_id || null,
          release_date: formData.release_date || null,
          duration: formData.duration ? parseInt(formData.duration) : null,
          language: formData.language || null,
          rating: formData.rating || null,
          price: parseFloat(formData.price),
          rental_expiry_duration: parseInt(formData.rental_expiry_duration),
          continents: formData.continents,
          regions: formData.regions,
          territories: formData.territories,
          thumbnail_url: thumbnailUrl,
          video_url: videoUrl,
          trailer_url: trailerUrl || null,
          status: 'approved',
          uploaded_by: user.id
        }])
        .select()
        .single();

      if (error) throw error;

      // Save cast assignments
      if (castAssignments.length > 0) {
        await saveCastAssignments(movie.id);
      }

      // Map content to creator (RPC)
      const { error: mapError } = await untypedSupabase.rpc(
        'map_content_to_creator',
        {
          p_content_id: movie.id,
          p_content_type: 'movie',
          p_creator_id: creatorProfileId,
        }
      );

      if (mapError) throw mapError;

      // Save normalized availability records
      if (formData.territories.length > 0) {
        const { data: territoryRows } = await supabase
          .from('geographic_territories')
          .select('code,name,region_name,continent_name')
          .in('code', formData.territories);

        const availabilityRows = (territoryRows || []).map((territory) => ({
          content_type: 'movie',
          content_id: movie.id,
          continent: territory.continent_name,
          region: territory.region_name,
          territory_code: territory.code,
          territory_name: territory.name,
        }));

        if (availabilityRows.length > 0) {
          const { error: availabilityError } = await untypedSupabase
            .from('content_availability')
            .insert(availabilityRows);
          if (availabilityError) throw availabilityError;
        }
      }

      toast({
        title: "Success",
        description: "Movie created successfully!",
      });

      navigate('/admin/movies');
    } catch (error) {
      console.error('[AddMovie] Submit failed:', error);
      toast({
        title: "Error",
        description: error instanceof Error ? error.message : "Failed to create movie",
        variant: "destructive",
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const isFormValid = () => {
    const errors = validateForm();
    return errors.length === 0;
  };

  return (
    <div className="min-h-screen bg-background">
      <div className="container mx-auto px-4 py-8">
        {/* Header */}
        <div className="flex items-center gap-4 mb-8">
          <Button 
            variant="ghost" 
            onClick={() => navigate('/admin/movies')}
            className="text-muted-foreground hover:text-foreground"
          >
            <ArrowLeft className="h-4 w-4 mr-2" />
            Back to Movies
          </Button>
          <div>
            <h1 className="text-3xl font-bold text-foreground">Add New Movie</h1>
            <p className="text-muted-foreground">Create a new movie entry with media and cast information</p>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-8">
          {/* Basic Information */}
          <Card className="gradient-card border-border shadow-card">
            <CardHeader>
              <CardTitle className="text-foreground flex items-center gap-2">
                Basic Information
                {!isFormValid() && (
                  <Badge variant="destructive" className="text-xs">
                    Required fields missing
                  </Badge>
                )}
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-6">
              {/* Title and Genre */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                <div className="space-y-2">
                  <Label htmlFor="title" className="text-foreground">
                    Movie Title *
                  </Label>
                  <Input
                    id="title"
                    value={formData.title}
                    onChange={(e) => handleInputChange('title', e.target.value)}
                    placeholder="Enter the movie title"
                    className="bg-input border-border text-foreground"
                    required
                  />
                </div>
                
                <div className="space-y-2">
                  <Label htmlFor="genre" className="text-foreground">Genre *</Label>
                  <Select onValueChange={(value) => handleInputChange('genre_id', value)}>
                    <SelectTrigger className="bg-input border-border text-foreground">
                      <SelectValue placeholder="Select a genre" />
                    </SelectTrigger>
                    <SelectContent>
                      {genres.map(genre => (
                        <SelectItem key={genre.id} value={genre.id}>
                          {genre.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>

              {/* Description */}
              <div className="space-y-2">
                <Label htmlFor="description" className="text-foreground">Description *</Label>
                <Textarea
                  id="description"
                  value={formData.description}
                  onChange={(e) => handleInputChange('description', e.target.value)}
                  placeholder="Enter movie description..."
                  rows={4}
                  className="bg-input border-border text-foreground resize-none"
                  required
                />
              </div>

              {/* Details Grid */}
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                <div className="space-y-2">
                  <Label htmlFor="release_date" className="text-foreground">Release Date</Label>
                  <Input
                    id="release_date"
                    type="date"
                    value={formData.release_date}
                    onChange={(e) => handleInputChange('release_date', e.target.value)}
                    className="bg-input border-border text-foreground"
                  />
                </div>
                
                <div className="space-y-2">
                  <Label htmlFor="duration" className="text-foreground">Duration (minutes)</Label>
                  <Input
                    id="duration"
                    type="number"
                    value={formData.duration}
                    onChange={(e) => handleInputChange('duration', e.target.value)}
                    placeholder="120"
                    className="bg-input border-border text-foreground"
                  />
                </div>
                
                <div className="space-y-2">
                  <Label htmlFor="language" className="text-foreground">Language</Label>
                  <Input
                    id="language"
                    value={formData.language}
                    onChange={(e) => handleInputChange('language', e.target.value)}
                    placeholder="English"
                    className="bg-input border-border text-foreground"
                  />
                </div>
              </div>

              {/* Pricing and Rating */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div className="space-y-2">
                  <Label htmlFor="rating" className="text-foreground">Rating</Label>
                  <Select onValueChange={(value) => handleInputChange('rating', value)}>
                    <SelectTrigger className="bg-input border-border text-foreground">
                      <SelectValue placeholder="Select rating" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="G">G - General Audiences</SelectItem>
                      <SelectItem value="PG">PG - Parental Guidance</SelectItem>
                      <SelectItem value="PG-13">PG-13 - Parents Strongly Cautioned</SelectItem>
                      <SelectItem value="R">R - Restricted</SelectItem>
                      <SelectItem value="NC-17">NC-17 - Adults Only</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                
                <div className="space-y-2">
                  <NairaInput
                    label="Price ₦ *"
                    value={parseFloat(formData.price) || 0}
                    onChange={(value) => handleInputChange('price', value.toString())}
                    placeholder="0.00"
                    required
                  />
                </div>
                
                <div className="space-y-2">
                  <Label htmlFor="rental_expiry" className="text-foreground">Rental Duration</Label>
                  <Select 
                    value={formData.rental_expiry_duration}
                    onValueChange={(value) => handleInputChange('rental_expiry_duration', value)}
                  >
                    <SelectTrigger className="bg-input border-border text-foreground">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="24">24 hours</SelectItem>
                      <SelectItem value="48">48 hours (default)</SelectItem>
                      <SelectItem value="72">72 hours</SelectItem>
                      <SelectItem value="168">7 days</SelectItem>
                      <SelectItem value="720">30 days</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>
            </CardContent>
          </Card>

              {/* Creator */}
              <Card className="gradient-card border-border shadow-card">
                <CardHeader>
                  <CardTitle className="text-foreground">Creator</CardTitle>
                </CardHeader>
                <CardContent>
                  <CreatorSelect
                    contentType="movie"
                    contentId={null}
                    required={true}
                    onChange={(nextCreatorId) => setCreatorProfileId(nextCreatorId)}
                  />
                </CardContent>
              </Card>

              {/* Media Files */}
              <Card className="gradient-card border-border shadow-card">
            <CardHeader>
              <CardTitle className="text-foreground">Media Files</CardTitle>
            </CardHeader>
            <CardContent className="space-y-6">
              <ChunkedUpload
                accept="image/*"
                onUploadComplete={(url) => setThumbnailUrl(url)}
                label="Movie Thumbnail *"
                description="Upload the movie poster/thumbnail"
                fileType="thumbnail"
                currentUrl={thumbnailUrl}
                maxSize={10}
              />

              <BackblazeUrlInput
                value={videoUrl}
                onChange={setVideoUrl}
                label="Movie Video URL *"
                required={true}
              />

              <BackblazeUrlInput
                value={trailerUrl}
                onChange={setTrailerUrl}
                label="Movie Trailer URL (Optional)"
                required={false}
              />
            </CardContent>
          </Card>

          {/* Cast and Crew */}
          <Card className="gradient-card border-border shadow-card">
            <CardHeader>
              <CardTitle className="text-foreground">Cast & Crew</CardTitle>
            </CardHeader>
            <CardContent>
              <CastCrewManager
                mode="select"
                onSelectionChange={handleCastCrewSelection}
                selectedIds={selectedCastCrew.map(c => c.id)}
              />

              {selectedCastCrew.length > 0 && (
                <div className="mt-6 space-y-4">
                  <h4 className="font-semibold text-foreground">Configure Cast & Crew Roles</h4>
                  {selectedCastCrew.map((member) => {
                    const assignment = castAssignments.find(a => a.cast_crew_id === member.id);
                    if (!assignment) return null;

                    return (
                      <Card key={member.id} className="p-4 bg-muted">
                        <div className="flex items-center gap-4">
                          <div className="flex-1">
                            <p className="font-medium text-foreground">{member.name}</p>
                            <p className="text-sm text-muted-foreground">{member.role}</p>
                          </div>
                          <div className="flex-1">
                            <Label className="text-foreground">Role in Movie</Label>
                            <Select
                              value={assignment.role_type}
                              onValueChange={(value) =>
                                updateCastAssignment(member.id, {
                                  role_type: value as MovieCastAssignment['role_type'],
                                })
                              }
                            >
                              <SelectTrigger className="bg-input border-border">
                                <SelectValue />
                              </SelectTrigger>
                              <SelectContent>
                                <SelectItem value="actor">Actor</SelectItem>
                                <SelectItem value="director">Director</SelectItem>
                                <SelectItem value="producer">Producer</SelectItem>
                                <SelectItem value="writer">Writer</SelectItem>
                              </SelectContent>
                            </Select>
                          </div>
                          {assignment.role_type === 'actor' && (
                            <div className="flex-1">
                              <Label className="text-foreground">Character Name</Label>
                              <Input
                                value={assignment.character_name || ''}
                                onChange={(e) => updateCastAssignment(member.id, { character_name: e.target.value })}
                                placeholder="Character name"
                                className="bg-input border-border"
                              />
                            </div>
                          )}
                        </div>
                      </Card>
                    );
                  })}
                </div>
              )}
            </CardContent>
          </Card>

          {/* Availability */}
          <Card className="gradient-card border-border shadow-card">
            <CardHeader>
              <CardTitle className="text-foreground">Regions & Territories</CardTitle>
            </CardHeader>
            <CardContent>
              <RegionTerritorySelector
                continents={formData.continents}
                regions={formData.regions}
                territories={formData.territories}
                onChange={(value) => setFormData(prev => ({
                  ...prev,
                  continents: value.continents,
                  regions: value.regions,
                  territories: value.territories,
                }))}
              />
            </CardContent>
          </Card>

          {/* Submit Section */}
          <div className="flex justify-end gap-4 pt-6">
            <Button
              type="button"
              variant="outline"
              onClick={() => navigate('/admin/movies')}
              disabled={isSubmitting}
              className="px-8"
            >
              Cancel
            </Button>
            <Button
              type="submit"
              disabled={!isFormValid() || isSubmitting}
              className="px-8 gradient-accent text-primary-foreground"
            >
              {isSubmitting ? (
                <>
                  <Save className="h-4 w-4 mr-2 animate-spin" />
                  Creating Movie...
                </>
              ) : (
                <>
                  <Save className="h-4 w-4 mr-2" />
                  Create Movie
                </>
              )}
            </Button>
          </div>

          {/* Validation Summary */}
          {!isFormValid() && (
            <Card className="p-4 bg-destructive/5 border-destructive/20">
              <div className="flex items-start gap-3">
                <Save className="h-5 w-5 text-destructive flex-shrink-0 mt-0.5" />
                <div>
                  <h4 className="font-medium text-destructive mb-2">Please complete the following:</h4>
                  <ul className="text-sm text-destructive space-y-1">
                    {validateForm().map((error, index) => (
                      <li key={index}>• {error}</li>
                    ))}
                  </ul>
                </div>
              </div>
            </Card>
          )}
        </form>
      </div>
    </div>
  );
};

export default AddMovieNew;